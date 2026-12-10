import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import 'note_screen.dart';

/// Log a solve from the phone: a LeetCode problem (link, name or number) or one from anywhere else.
class LogScreen extends StatefulWidget {
  const LogScreen({super.key});

  @override
  State<LogScreen> createState() => _LogScreenState();
}

class _LogScreenState extends State<LogScreen> {
  bool _leetcode = true;
  final _problem = TextEditingController();
  final _title = TextEditingController();
  final _link = TextEditingController();
  final _note = TextEditingController();
  String _difficulty = 'MEDIUM';
  String _status = 'SOLVED';
  DateTime _when = DateTime.now();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_problem, _title, _link, _note]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final app = AppScope.read(context);
    final body = <String, dynamic>{'status': _status, 'solvedAt': _whenIso()};
    if (_note.text.trim().isNotEmpty) body['notes'] = _note.text.trim();
    if (_leetcode) {
      if (_problem.text.trim().isEmpty) {
        setState(() => _error = 'Type a problem name, number or link.');
        return;
      }
      body['leetcode'] = leetcodeInput(_problem.text);
    } else {
      if (_title.text.trim().isEmpty) {
        setState(() => _error = 'Give the problem a title.');
        return;
      }
      body.addAll({'title': _title.text.trim(), 'difficulty': _difficulty, 'source': 'OTHER'});
      if (_link.text.trim().isNotEmpty) body['url'] = _link.text.trim();
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final created = Map<String, dynamic>.from(await app.api.post('/problems', body) as Map);
      app.dataChanged();
      if (!mounted) return;
      final problem = Map<String, dynamic>.from((created['problem'] as Map?) ?? const {});
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Logged ${problemTitle(problem)}. Add your notes while it\'s fresh.')));
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => NoteScreen(id: created['id'] as String, initial: created, startEditing: true)));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Noon on the chosen day, so the solve lands on that date in any time zone nearby.
  String _whenIso() {
    final now = DateTime.now();
    final sameDay = _when.year == now.year && _when.month == now.month && _when.day == now.day;
    final t = sameDay ? now : DateTime(_when.year, _when.month, _when.day, 12);
    return t.toUtc().toIso8601String();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(context: context, initialDate: _when, firstDate: DateTime(now.year - 3), lastDate: now);
    if (picked != null) setState(() => _when = picked);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final day = dayKey(_when);
    final whenText = day == today() ? 'Today' : day == addDays(today(), -1) ? 'Yesterday' : shortDate(day);
    return Scaffold(
      appBar: AppBar(title: const Text('Log a solve')),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            SegmentedButton<bool>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: true, label: Text('LeetCode'), icon: Icon(Icons.code_rounded)),
                ButtonSegment(value: false, label: Text('Elsewhere'), icon: Icon(Icons.public_rounded)),
              ],
              selected: {_leetcode},
              onSelectionChanged: (s) => setState(() {
                _leetcode = s.first;
                _error = null;
              }),
            ),
            const SizedBox(height: 16),
            if (_leetcode) ...[
              TextField(
                controller: _problem,
                autofocus: true,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                decoration: const InputDecoration(labelText: 'Problem', hintText: 'Two Sum, 1, or a leetcode.com link'),
              ),
              const SizedBox(height: 6),
              Text('Names need the exact LeetCode title. Numbers work for problems CodeAtlas already knows.',
                  style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
            ] else ...[
              TextField(controller: _title, autofocus: true, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Title', hintText: 'e.g. Aggressive Cows')),
              const SizedBox(height: 12),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: [for (final d in ['EASY', 'MEDIUM', 'HARD']) ButtonSegment(value: d, label: Text(difficultyLabel(d)))],
                selected: {_difficulty},
                onSelectionChanged: (s) => setState(() => _difficulty = s.first),
              ),
              const SizedBox(height: 12),
              TextField(controller: _link, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'Link (optional)', hintText: 'https://…')),
            ],
            const SizedBox(height: 20),
            const Text('How did it go?', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: [for (final e in statusLabels.entries) ButtonSegment(value: e.key, label: Text(e.value, style: const TextStyle(fontSize: 12.5)))],
              selected: {_status},
              onSelectionChanged: (s) => setState(() => _status = s.first),
            ),
            const SizedBox(height: 6),
            Text(
              _status == 'SOLVED' ? 'It comes back for revision on the usual schedule.' : "It goes straight into today's revision queue.",
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.event_rounded),
              title: const Text('Solved'),
              trailing: TextButton(onPressed: _pickDate, child: Text(whenText)),
            ),
            TextField(
              controller: _note,
              minLines: 2,
              maxLines: 6,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Quick note (optional)', hintText: 'The key idea, in a line or two'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: TextStyle(color: scheme.error)),
            ],
            const SizedBox(height: 20),
            FilledButton.icon(
              onPressed: _busy ? null : _submit,
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
              icon: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.check_rounded),
              label: const Text('Log it'),
            ),
            const SizedBox(height: 10),
            Text('Solving on LeetCode with the extension logs it for you; this is for everything else.',
                textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
          ],
        ),
      ),
    );
  }
}
