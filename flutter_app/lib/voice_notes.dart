import 'dart:async';
import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import 'api.dart';
import 'state.dart';
import 'util.dart';

const _maxLength = Duration(minutes: 5);

String _clock(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

/// Voice notes on one problem: record, play back and delete.
class VoiceNotes extends StatefulWidget {
  const VoiceNotes({super.key, required this.problemId});
  final String problemId;

  @override
  State<VoiceNotes> createState() => _VoiceNotesState();
}

class _VoiceNotesState extends State<VoiceNotes> {
  final _recorder = AudioRecorder();
  final _player = AudioPlayer();
  StreamSubscription<void>? _completeSub;
  List<Json>? _items;
  String? _error;
  bool _recording = false;
  bool _uploading = false;
  DateTime? _startedAt;
  Timer? _ticker;
  String? _playingId;
  String? _loadingId;

  @override
  void initState() {
    super.initState();
    _completeSub = _player.onPlayerComplete.listen((_) {
      if (mounted) setState(() => _playingId = null);
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _completeSub?.cancel();
    _player.dispose();
    _recorder.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/voice', query: {'problem': widget.problemId});
      final items = (((r.data as Map)['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (mounted) setState(() => _items = items);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  void _toast(String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

  Future<void> _startRecording() async {
    if (!await _recorder.hasPermission()) {
      _toast('CodeAtlas needs the microphone to record. Allow it in Android settings.');
      return;
    }
    await _player.stop();
    final dir = await getTemporaryDirectory();
    final path = '${dir.path}/voice-${DateTime.now().millisecondsSinceEpoch}.m4a';
    // Mono AAC at 48 kbps: about 350 KB a minute, fine for speech.
    await _recorder.start(const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 48000, sampleRate: 44100, numChannels: 1), path: path);
    setState(() {
      _recording = true;
      _playingId = null;
      _startedAt = DateTime.now();
    });
    _ticker = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (!mounted) return;
      if (DateTime.now().difference(_startedAt!) >= _maxLength) {
        _stopRecording();
      } else {
        setState(() {});
      }
    });
  }

  Future<void> _stopRecording({bool discard = false}) async {
    final api = AppScope.read(context).api;
    _ticker?.cancel();
    final started = _startedAt;
    final path = await _recorder.stop();
    setState(() => _recording = false);
    if (discard || path == null || started == null) {
      if (path != null) await File(path).delete().catchError((_) => File(path));
      return;
    }
    final duration = DateTime.now().difference(started);
    if (duration < const Duration(seconds: 1)) {
      _toast('That was too short. Tap the mic, talk, then tap stop.');
      return;
    }
    setState(() => _uploading = true);
    try {
      final file = File(path);
      final bytes = await file.readAsBytes();
      final saved = await api.upload('/voice', {'problem': widget.problemId, 'durationMs': '${duration.inMilliseconds}'}, bytes, 'audio/mp4');
      // Keep the recording as the local copy so it plays back without downloading.
      final id = (saved as Map)['id'] as String;
      await file.rename(await _localPath(id));
      if (mounted) setState(() => _items = [...?_items, Map<String, dynamic>.from(saved)]);
    } on ApiException catch (e) {
      if (mounted) _toast(e.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<String> _localPath(String id) async => '${(await getTemporaryDirectory()).path}/voice-note-$id.m4a';

  Future<void> _togglePlay(Json item) async {
    final id = item['id'] as String;
    if (_playingId == id) {
      await _player.stop();
      setState(() => _playingId = null);
      return;
    }
    final api = AppScope.read(context).api;
    try {
      final file = File(await _localPath(id));
      if (!await file.exists()) {
        setState(() => _loadingId = id);
        await file.writeAsBytes(await api.download('/voice/$id/audio'));
      }
      await _player.stop();
      await _player.play(DeviceFileSource(file.path));
      if (mounted) setState(() => _playingId = id);
    } on ApiException catch (e) {
      _toast(e.message);
    } catch (_) {
      _toast("Couldn't play that voice note.");
    } finally {
      if (mounted) setState(() => _loadingId = null);
    }
  }

  Future<void> _delete(Json item) async {
    final id = item['id'] as String;
    final api = AppScope.read(context).api;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete this voice note?'),
        content: const Text("It's removed from your account and can't be brought back."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      if (_playingId == id) await _player.stop();
      await api.delete('/voice/$id');
      final file = File(await _localPath(id));
      if (await file.exists()) await file.delete();
      if (mounted) setState(() => _items = _items?.where((i) => i['id'] != id).toList());
    } on ApiException catch (e) {
      _toast(e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final items = _items;
    final elapsed = _recording && _startedAt != null ? DateTime.now().difference(_startedAt!) : Duration.zero;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Icon(Icons.mic_none_rounded, size: 18, color: scheme.primary),
        const SizedBox(width: 6),
        const Expanded(child: Text('Voice notes', style: TextStyle(fontWeight: FontWeight.w700))),
        if (_uploading) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
      ]),
      const SizedBox(height: 8),
      if (_error != null && items == null)
        Text(_error!, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13))
      else if (items == null)
        const LinearProgressIndicator()
      else
        for (final item in items)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Material(
              color: scheme.surfaceContainerHighest.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(14),
              child: Row(children: [
                IconButton(
                  onPressed: _recording ? null : () => _togglePlay(item),
                  icon: _loadingId == item['id']
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                      : Icon(_playingId == item['id'] ? Icons.stop_rounded : Icons.play_arrow_rounded, color: scheme.primary),
                ),
                Expanded(
                  child: Text(
                    '${_clock(Duration(milliseconds: (item['durationMs'] as num).toInt()))} · ${relativeDay(item['createdAt'] as String?)}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
                IconButton(onPressed: _recording ? null : () => _delete(item), icon: const Icon(Icons.delete_outline_rounded), tooltip: 'Delete'),
              ]),
            ),
          ),
      const SizedBox(height: 4),
      if (_recording)
        Row(children: [
          Icon(Icons.fiber_manual_record_rounded, color: scheme.error, size: 16),
          const SizedBox(width: 6),
          Expanded(child: Text('Recording ${_clock(elapsed)} / ${_clock(_maxLength)}', style: const TextStyle(fontWeight: FontWeight.w600))),
          TextButton(onPressed: () => _stopRecording(discard: true), child: const Text('Cancel')),
          FilledButton.icon(onPressed: () => _stopRecording(), icon: const Icon(Icons.stop_rounded), label: const Text('Save')),
        ])
      else
        OutlinedButton.icon(
          onPressed: _uploading || items == null ? null : _startRecording,
          icon: const Icon(Icons.mic_rounded),
          label: Text(items?.isEmpty ?? true ? 'Record a voice note' : 'Record another'),
        ),
    ]);
  }
}
