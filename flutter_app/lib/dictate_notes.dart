import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:speech_to_text/speech_recognition_error.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

import 'api.dart';
import 'state.dart';
import 'ui.dart';

/// Note fields the server can fill from what the user said, with their names on screen.
const _fieldNames = {
  'approach': 'Approach',
  'timeComplexity': 'Time complexity',
  'timeNote': 'Time complexity',
  'spaceComplexity': 'Space complexity',
  'spaceNote': 'Space complexity',
  'insights': 'Key insights',
  'pitfalls': 'Pitfalls',
};

/// Fills an empty field, or adds the new text below what's there. Complexities that are already
/// set keep their value.
String mergeNoteField(String? current, String added, {bool short = false}) {
  final now = (current ?? '').trim();
  final add = added.trim();
  if (now.isEmpty) return add;
  if (short || now.contains(add)) return now;
  return '$now\n\n$add';
}

enum _Stage { idle, listening, review, writing }

/// "Explain it out loud": Android's speech recognition turns speech into text, then the server's
/// AI organises it into the note's sections, which are saved on the problem.
class DictateNotes extends StatefulWidget {
  const DictateNotes({super.key, required this.item, required this.onSaved});
  final Json item;
  final ValueChanged<Json> onSaved;

  @override
  State<DictateNotes> createState() => _DictateNotesState();
}

class _DictateNotesState extends State<DictateNotes> {
  final _speech = SpeechToText();
  final _text = TextEditingController();
  _Stage _stage = _Stage.idle;
  bool _ready = false;
  bool _wanted = false;
  /// Text from listening sessions that have ended (Android ends one at every pause).
  String _said = '';
  /// The running session's words so far (partial until Android finalises them).
  String _live = '';
  /// Which session results belong to, so a late result from an ended session can't replace the new one.
  int _session = 0;
  String? _error;
  List<String>? _filled;

  @override
  void dispose() {
    _wanted = false;
    _speech.cancel();
    _text.dispose();
    super.dispose();
  }

  Future<bool> _init() async {
    if (_ready) return true;
    _ready = await _speech.initialize(onError: _onError, onStatus: _onStatus);
    return _ready;
  }

  Future<void> _start() async {
    setState(() {
      _error = null;
      _filled = null;
      _said = '';
      _live = '';
    });
    final ok = await _init();
    if (!mounted) return;
    if (!ok) {
      setState(() => _error = "Speech recognition isn't available. Allow the microphone for CodeAtlas in Android settings, and check that Google speech services are installed.");
      return;
    }
    _wanted = true;
    setState(() => _stage = _Stage.listening);
    await _listen();
  }

  /// Moves the running session's words into the kept text.
  void _commitLive() {
    final words = _live.trim();
    if (words.isNotEmpty) _said = _said.isEmpty ? words : '$_said $words';
    _live = '';
  }

  Future<void> _listen() async {
    if (!_wanted) return;
    // A new session starts after each pause: keep everything said so far.
    if (mounted) setState(_commitLive);
    final session = ++_session;
    try {
      await _speech.listen(
        onResult: (r) => _onResult(r, session),
        listenFor: const Duration(minutes: 5),
        pauseFor: const Duration(seconds: 8),
        listenOptions: SpeechListenOptions(listenMode: ListenMode.dictation, partialResults: true, cancelOnError: false, autoPunctuation: true),
      );
    } catch (_) {
      if (mounted) _finish(error: "Couldn't start listening. Try again.");
    }
  }

  void _onResult(SpeechRecognitionResult r, int session) {
    // Each result holds the whole session's words so far (partial or final). Results from a
    // session that has already ended were kept when the next one started.
    if (!mounted || session != _session) return;
    final words = r.recognizedWords.trim();
    if (words.isEmpty) return;
    setState(() => _live = words);
  }

  void _onStatus(String status) {
    // Android stops after a pause; keep listening until the user taps Stop.
    if (status == SpeechToText.doneStatus && _wanted && _stage == _Stage.listening) {
      Future.delayed(const Duration(milliseconds: 150), _listen);
    }
  }

  void _onError(SpeechRecognitionError e) {
    if (!mounted) return;
    // No speech / no match during a pause: just carry on.
    if (e.errorMsg == 'error_no_match' || e.errorMsg == 'error_speech_timeout') return;
    if (e.errorMsg == 'error_permission' || e.errorMsg == 'error_insufficient_permissions') {
      _finish(error: 'CodeAtlas needs the microphone. Allow it in Android settings and try again.');
    } else if (e.errorMsg == 'error_network' || e.errorMsg == 'error_network_timeout' || e.errorMsg == 'error_server') {
      _finish(error: "Speech recognition couldn't reach Google. Check your connection and try again.");
    } else if (e.permanent && e.errorMsg != 'error_busy' && e.errorMsg != 'error_client') {
      _finish(error: 'Listening stopped (${e.errorMsg.replaceFirst('error_', '').replaceAll('_', ' ')}).');
    }
  }

  Future<void> _stop() async {
    _wanted = false;
    await _speech.stop();
    // The last phrase can arrive just after stopping.
    await Future.delayed(const Duration(milliseconds: 400));
    if (mounted) _finish();
  }

  void _finish({String? error}) {
    _wanted = false;
    _speech.cancel();
    _commitLive();
    final all = _said.trim();
    setState(() {
      _error = error;
      _text.text = all;
      _stage = all.isEmpty ? _Stage.idle : _Stage.review;
      if (all.isEmpty && error == null) _error = "Didn't catch anything. Tap the mic and talk a bit closer to the phone.";
    });
  }

  Future<void> _write() async {
    final transcript = _text.text.trim();
    if (transcript.length < 15) {
      setState(() => _error = 'Say a little more first: the idea, the complexity, the edge cases.');
      return;
    }
    final app = AppScope.read(context);
    final id = widget.item['id'] as String;
    setState(() {
      _stage = _Stage.writing;
      _error = null;
    });
    try {
      final r = Map<String, dynamic>.from(await app.api.post('/ai/problems/$id/voice-notes', {'transcript': transcript}) as Map);
      final generated = Map<String, dynamic>.from((r['note'] as Map?) ?? const {});
      await _save(generated);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _stage = _Stage.review;
          _error = '${e.message} You can still add it as it is.';
        });
      }
    }
  }

  Future<void> _addAsIs() async {
    final transcript = _text.text.trim();
    if (transcript.isEmpty) return;
    setState(() {
      _stage = _Stage.writing;
      _error = null;
    });
    await _save({'approach': transcript});
  }

  Future<void> _save(Map<String, dynamic> generated) async {
    final app = AppScope.read(context);
    final id = widget.item['id'] as String;
    final current = Map<String, dynamic>.from((widget.item['note'] as Map?) ?? const {});
    final changes = <String, String>{};
    final names = <String>[];
    generated.forEach((key, value) {
      if (value is! String || value.trim().isEmpty || !_fieldNames.containsKey(key)) return;
      final before = (current[key] as String?) ?? '';
      final after = mergeNoteField(before, value, short: key == 'timeComplexity' || key == 'spaceComplexity');
      if (after != before.trim()) {
        changes[key] = after;
        names.add(_fieldNames[key]!);
      }
    });
    try {
      if (changes.isNotEmpty) {
        final saved = await app.api.patch('/problems/$id', {'note': changes});
        app.dataChanged();
        if (saved is Map) widget.onSaved(Map<String, dynamic>.from(saved));
      }
      if (!mounted) return;
      setState(() {
        _stage = _Stage.idle;
        _filled = names.toSet().toList();
        _text.clear();
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _stage = _Stage.review;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final listening = _stage == _Stage.listening;
    final writing = _stage == _Stage.writing;
    return Surface(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Icon(Icons.record_voice_over_rounded, size: 20, color: c.accent),
          const SizedBox(width: 8),
          const Expanded(child: Text('Explain it out loud', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15.5))),
        ]),
        const SizedBox(height: 6),
        Text(
          listening
              ? 'Listening… talk through the idea, the complexity and the edge cases. Tap Stop when you\'re done.'
              : 'Talk through your solution and CodeAtlas writes the notes for you.',
          style: TextStyle(color: c.ink2, fontSize: 13.5, height: 1.35),
        ),
        const SizedBox(height: 14),
        if (listening) ...[
          Container(
            constraints: const BoxConstraints(minHeight: 72),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(12)),
            child: Text.rich(TextSpan(children: [
              TextSpan(text: _said.isEmpty && _live.isEmpty ? 'Start talking…' : _said, style: TextStyle(color: _said.isEmpty && _live.isEmpty ? c.muted : c.ink)),
              if (_live.isNotEmpty) TextSpan(text: '${_said.isEmpty ? '' : ' '}$_live…', style: TextStyle(color: c.ink2, fontStyle: FontStyle.italic)),
            ]), style: const TextStyle(fontSize: 14.5, height: 1.4)),
          ),
          const SizedBox(height: 12),
          AppButton(label: 'Stop', icon: Icons.stop_rounded, kind: ButtonKind.danger, height: 48, onTap: _stop),
        ] else if (_stage == _Stage.review || writing) ...[
          TextField(
            controller: _text,
            enabled: !writing,
            minLines: 3,
            maxLines: 8,
            decoration: const InputDecoration(labelText: 'What you said', hintText: 'Fix any words it got wrong'),
          ),
          const SizedBox(height: 12),
          AppButton(label: writing ? 'Writing notes…' : 'Turn into notes', icon: Icons.auto_awesome_rounded, kind: ButtonKind.accent, height: 48, busy: writing, onTap: writing ? null : _write),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: AppButton(label: 'Add as it is', kind: ButtonKind.secondary, height: 44, onTap: writing ? null : _addAsIs)),
            const SizedBox(width: 8),
            Expanded(child: AppButton(label: 'Discard', kind: ButtonKind.secondary, height: 44, onTap: writing ? null : () => setState(() {
                  _stage = _Stage.idle;
                  _text.clear();
                  _error = null;
                }))),
          ]),
        ] else
          AppButton(label: 'Start talking', icon: Icons.mic_rounded, kind: ButtonKind.accent, height: 48, onTap: _start),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: c.badBg, borderRadius: BorderRadius.circular(12)),
            child: Text(_error!, style: TextStyle(color: c.badInk, fontSize: 13.5)),
          ),
        ],
        if (_filled != null && _stage == _Stage.idle) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: c.goodBg, borderRadius: BorderRadius.circular(12)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.check_circle_rounded, size: 18, color: c.goodInk),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  _filled!.isEmpty ? 'Nothing new to add: your notes already say that.' : 'Added to ${_filled!.join(', ')}. Check the Notes tab and edit anything that\'s off.',
                  style: TextStyle(color: c.goodInk, fontSize: 13.5),
                ),
              ),
            ]),
          ),
        ],
      ]),
    );
  }
}
