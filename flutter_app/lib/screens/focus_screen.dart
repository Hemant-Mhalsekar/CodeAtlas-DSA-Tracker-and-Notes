import 'dart:async';
import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';

import '../reminders.dart';
import '../state.dart';
import '../util.dart';
import 'log_screen.dart';

/// A focus timer. The end time is saved on the phone and a notification is scheduled,
/// so the session keeps going if you leave the screen or lock the phone.
class FocusScreen extends StatefulWidget {
  const FocusScreen({super.key});

  @override
  State<FocusScreen> createState() => _FocusScreenState();
}

const _endKey = 'focus_end';
const _lengthKey = 'focus_length';
const _labelKey = 'focus_label';
String _sessionsKey(String day) => 'focus_sessions_$day';

class _FocusScreenState extends State<FocusScreen> {
  int _minutes = 25;
  final _label = TextEditingController();
  DateTime? _end;
  Timer? _ticker;
  bool _finished = false;

  @override
  void initState() {
    super.initState();
    final prefs = AppScope.read(context).prefs;
    _minutes = prefs.getInt(_lengthKey) ?? 25;
    _label.text = prefs.getString(_labelKey) ?? '';
    final saved = prefs.getInt(_endKey);
    if (saved != null) {
      final end = DateTime.fromMillisecondsSinceEpoch(saved);
      if (end.isAfter(DateTime.now())) {
        _end = end;
        _startTicker();
      } else {
        // It ended while the screen was closed.
        prefs.remove(_endKey);
        _countSession();
        _finished = true;
      }
    }
  }

  void _countSession() {
    final prefs = AppScope.read(context).prefs;
    final key = _sessionsKey(today());
    prefs.setInt(key, (prefs.getInt(key) ?? 0) + 1);
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _label.dispose();
    super.dispose();
  }

  void _startTicker() {
    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (_end != null && !DateTime.now().isBefore(_end!)) {
        _finish(record: true);
      } else {
        setState(() {});
      }
    });
  }

  Future<void> _start() async {
    final prefs = AppScope.read(context).prefs;
    final messenger = ScaffoldMessenger.of(context);
    final end = DateTime.now().add(Duration(minutes: _minutes));
    await prefs.setInt(_endKey, end.millisecondsSinceEpoch);
    await prefs.setInt(_lengthKey, _minutes);
    await prefs.setString(_labelKey, _label.text.trim());
    setState(() {
      _end = end;
      _finished = false;
    });
    _startTicker();
    final allowed = await Reminders.instance.requestPermission();
    await Reminders.instance.scheduleFocusEnd(end, _label.text.trim().isEmpty ? 'Your $_minutes-minute session' : _label.text.trim());
    if (!allowed) {
      messenger.showSnackBar(const SnackBar(content: Text("Notifications are off, so you'll only see the end here.")));
    }
  }

  Future<void> _stop() async {
    final prefs = AppScope.read(context).prefs;
    _ticker?.cancel();
    await prefs.remove(_endKey);
    await Reminders.instance.cancelFocus();
    setState(() => _end = null);
  }

  void _finish({required bool record}) {
    _ticker?.cancel();
    final prefs = AppScope.read(context).prefs;
    prefs.remove(_endKey);
    if (record) _countSession();
    if (mounted) {
      setState(() {
        _end = null;
        _finished = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final prefs = AppScope.of(context).prefs;
    final sessions = prefs.getInt(_sessionsKey(today())) ?? 0;
    final running = _end != null;
    final left = running ? _end!.difference(DateTime.now()) : Duration(minutes: _minutes);
    final total = Duration(minutes: _minutes).inSeconds;
    final progress = running ? 1 - left.inSeconds / total : 0.0;
    String two(int n) => n.toString().padLeft(2, '0');
    final clock = '${two(left.inMinutes)}:${two(left.inSeconds % 60)}';

    return Scaffold(
      appBar: AppBar(title: const Text('Focus timer')),
      body: SafeArea(
        top: false,
        child: ListView(padding: const EdgeInsets.all(24), children: [
          const SizedBox(height: 12),
          Center(
            child: SizedBox(
              width: 240,
              height: 240,
              child: Stack(alignment: Alignment.center, children: [
                SizedBox.expand(
                  child: CircularProgressIndicator(
                    value: progress.clamp(0.0, 1.0),
                    strokeWidth: 10,
                    strokeCap: StrokeCap.round,
                    backgroundColor: scheme.surfaceContainerHighest,
                  ),
                ),
                Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(_finished ? 'Done!' : clock, style: const TextStyle(fontSize: 48, fontWeight: FontWeight.w800, fontFeatures: [FontFeature.tabularFigures()])),
                  if (running && _label.text.trim().isNotEmpty)
                    SizedBox(
                      width: 180,
                      child: Text(_label.text.trim(), textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: scheme.onSurfaceVariant)),
                    ),
                ]),
              ]),
            ),
          ),
          const SizedBox(height: 28),
          if (!running) ...[
            Center(
              child: Wrap(spacing: 8, children: [
                for (final m in const [15, 25, 45, 60, 90])
                  ChoiceChip(
                    label: Text('$m min'),
                    selected: _minutes == m,
                    onSelected: (_) => setState(() {
                      _minutes = m;
                      _finished = false;
                    }),
                  ),
              ]),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _label,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Working on (optional)', hintText: 'e.g. Sliding window problems'),
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _start,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)),
              icon: const Icon(Icons.play_arrow_rounded),
              label: Text(_finished ? 'Start another' : 'Start'),
            ),
            if (_finished) ...[
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LogScreen())),
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                icon: const Icon(Icons.add_task_rounded),
                label: const Text('Log what you solved'),
              ),
            ],
          ] else
            OutlinedButton.icon(
              onPressed: _stop,
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(54)),
              icon: const Icon(Icons.stop_rounded),
              label: const Text('Stop'),
            ),
          const SizedBox(height: 24),
          Text(
            sessions == 0 ? 'No focus sessions yet today.' : '$sessions focus session${sessions == 1 ? '' : 's'} today.',
            textAlign: TextAlign.center,
            style: TextStyle(color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 6),
          Text('You can leave this screen; you\'ll get a notification when time is up.',
              textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
        ]),
      ),
    );
  }
}
