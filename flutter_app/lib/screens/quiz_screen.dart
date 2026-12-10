import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';
import 'note_screen.dart';

enum QuizMode {
  pattern('Which pattern is this?', 'Pick the pattern that solves it', Icons.track_changes_rounded),
  complexity("What's the complexity?", 'Time complexity of your approach', Icons.speed_rounded),
  mistake('What went wrong last time?', 'Remember the mistake you logged', Icons.warning_amber_rounded);

  const QuizMode(this.title, this.subtitle, this.icon);
  final String title;
  final String subtitle;
  final IconData icon;
}

class _Question {
  _Question(this.card, this.options, this.correct, this.accepted);
  final Json card;
  final List<String> options;
  final String correct;

  /// Every option that counts as right (a problem can have several patterns or mistakes).
  final Set<String> accepted;
}

/// Multiple-choice quizzes built from your own problems and notes.
class QuizScreen extends StatefulWidget {
  const QuizScreen({super.key, required this.mode});
  final QuizMode mode;

  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  static const _length = 10;
  final _random = Random();
  List<_Question>? _questions;
  String? _error;
  int _index = 0;
  String? _picked;
  final List<Json> _missed = [];
  int _right = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/revision/cards', query: {'deck': 'all', 'limit': '100'});
      final cards = (((r.data as Map)['cards'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (mounted) setState(() => _questions = _build(cards));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  List<String> _strings(Object? list) => ((list as List?) ?? const []).whereType<String>().where((s) => s.trim().isNotEmpty).toList();

  String? _time(Json card) {
    final v = (card['note'] as Map?)?['timeComplexity'];
    return v is String && v.trim().isNotEmpty ? v.trim() : null;
  }

  List<String> _answersFor(Json card) => switch (widget.mode) {
        QuizMode.pattern => {..._strings(card['topics']), ..._strings(card['patterns'])}.toList(),
        QuizMode.complexity => [if (_time(card) != null) _time(card)!],
        QuizMode.mistake => _strings(card['mistakes']),
      };

  String _key(String s) => widget.mode == QuizMode.complexity ? normalizeComplexity(s) : s.toLowerCase().trim();

  List<_Question> _build(List<Json> cards) {
    final usable = cards.where((c) => _answersFor(c).isNotEmpty).toList()..shuffle(_random);
    final fallback = switch (widget.mode) {
      QuizMode.pattern => commonPatterns,
      QuizMode.complexity => commonComplexities,
      QuizMode.mistake => mistakePresets,
    };
    // Distractors come from your other problems first, then the usual suspects.
    final pool = <String>[for (final c in cards) ..._answersFor(c), ...fallback];
    final out = <_Question>[];
    for (final card in usable.take(_length)) {
      final answers = _answersFor(card);
      final accepted = answers.map(_key).toSet();
      final correct = answers[_random.nextInt(answers.length)];
      final wrong = <String, String>{};
      for (final s in [...pool]..shuffle(_random)) {
        final k = _key(s);
        if (!accepted.contains(k) && !wrong.containsKey(k)) wrong[k] = s;
        if (wrong.length == 3) break;
      }
      final options = [correct, ...wrong.values]..shuffle(_random);
      out.add(_Question(card, options, correct, accepted));
    }
    return out;
  }

  void _answer(String option) {
    if (_picked != null) return;
    final q = _questions![_index];
    final right = q.accepted.contains(_key(option));
    setState(() {
      _picked = option;
      if (right) {
        _right++;
      } else {
        _missed.add(q.card);
      }
    });
  }

  void _next() => setState(() {
        _index++;
        _picked = null;
      });

  @override
  Widget build(BuildContext context) {
    final questions = _questions;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.mode.title),
        actions: [
          if (questions != null && questions.isNotEmpty && _index < questions.length)
            Center(child: Padding(padding: const EdgeInsets.only(right: 16), child: Text('${_index + 1} / ${questions.length}'))),
        ],
      ),
      body: SafeArea(
        top: false,
        child: _error != null
            ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your problems", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            : questions == null
                ? const Center(child: CircularProgressIndicator())
                : questions.isEmpty
                    ? MessageView(icon: widget.mode.icon, title: 'Nothing to quiz yet', body: _emptyHint())
                    : _index >= questions.length
                        ? _summary(context, questions.length)
                        : _question(context, questions[_index]),
      ),
    );
  }

  String _emptyHint() => switch (widget.mode) {
        QuizMode.pattern => 'Add patterns to your problems (Notes → a problem → Edit) and they turn into questions here.',
        QuizMode.complexity => 'Write the time complexity in your notes (Notes → a problem → Edit) to quiz yourself on it.',
        QuizMode.mistake => 'Tag the mistakes you make on a problem (Notes → a problem → Edit) and this quiz asks you about them.',
      };

  Widget _question(BuildContext context, _Question q) {
    final scheme = Theme.of(context).colorScheme;
    final problem = Map<String, dynamic>.from((q.card['problem'] as Map?) ?? const {});
    final answered = _picked != null;
    final gotIt = answered && q.accepted.contains(_key(_picked!));
    return ListView(padding: const EdgeInsets.all(16), children: [
      ClipRRect(
        borderRadius: BorderRadius.circular(99),
        child: LinearProgressIndicator(value: _index / _questions!.length, minHeight: 4, backgroundColor: scheme.surfaceContainerHighest),
      ),
      const SizedBox(height: 20),
      Panel(
        child: Column(children: [
          DifficultyBadge(problem['difficulty'] as String?),
          const SizedBox(height: 10),
          Text(problemTitle(problem), textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          Text(widget.mode.subtitle, textAlign: TextAlign.center, style: TextStyle(color: scheme.onSurfaceVariant)),
        ]),
      ),
      const SizedBox(height: 16),
      for (final option in q.options) _option(context, q, option),
      if (answered) ...[
        const SizedBox(height: 8),
        Row(children: [
          Icon(gotIt ? Icons.check_circle_rounded : Icons.cancel_rounded, color: difficultyColorOf(context, gotIt ? 'EASY' : 'HARD')),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              gotIt ? 'Right!' : 'It was ${q.correct}${q.accepted.length > 1 ? ' (one of ${q.accepted.length} you tagged)' : ''}.',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        ]),
        const SizedBox(height: 8),
        Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('See my notes'),
            children: [NoteView(q.card, collapseCode: true)],
          ),
        ),
        const SizedBox(height: 8),
        FilledButton(
          onPressed: _next,
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
          child: Text(_index + 1 == _questions!.length ? 'See results' : 'Next'),
        ),
      ],
    ]);
  }

  Widget _option(BuildContext context, _Question q, String option) {
    final scheme = Theme.of(context).colorScheme;
    final answered = _picked != null;
    final right = q.accepted.contains(_key(option));
    Color? color;
    if (answered && right) color = difficultyColorOf(context, 'EASY');
    if (answered && option == _picked && !right) color = difficultyColorOf(context, 'HARD');
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: OutlinedButton(
        onPressed: answered ? null : () => _answer(option),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          alignment: Alignment.centerLeft,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          side: BorderSide(color: color ?? scheme.outlineVariant, width: color == null ? 1 : 2),
          backgroundColor: color?.withValues(alpha: 0.10),
          foregroundColor: scheme.onSurface,
          disabledForegroundColor: color ?? scheme.onSurfaceVariant,
        ),
        child: Text(option, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
      ),
    );
  }

  Widget _summary(BuildContext context, int total) {
    final scheme = Theme.of(context).colorScheme;
    return ListView(padding: const EdgeInsets.all(24), children: [
      const SizedBox(height: 16),
      CircleAvatar(radius: 34, backgroundColor: scheme.primaryContainer, child: Icon(widget.mode.icon, size: 32, color: scheme.primary)),
      const SizedBox(height: 16),
      Text('$_right / $total', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
      Text(
        _right == total ? 'Perfect score!' : _right >= total * 0.7 ? 'Nice work.' : 'Worth another look.',
        textAlign: TextAlign.center,
        style: TextStyle(color: scheme.onSurfaceVariant),
      ),
      if (_missed.isNotEmpty) ...[
        const SizedBox(height: 24),
        const Text('Missed', style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        for (final card in _missed)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Panel(
              padding: const EdgeInsets.all(14),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NoteScreen(id: card['id'] as String, initial: card))),
              child: Row(children: [
                Expanded(child: Text(problemTitle(Map<String, dynamic>.from((card['problem'] as Map?) ?? const {})), style: const TextStyle(fontWeight: FontWeight.w600))),
                const Icon(Icons.chevron_right_rounded),
              ]),
            ),
          ),
      ],
      const SizedBox(height: 16),
      FilledButton(
        onPressed: () => setState(() {
          _questions = null;
          _index = 0;
          _right = 0;
          _picked = null;
          _missed.clear();
          _load();
        }),
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
        child: const Text('Play again'),
      ),
      const SizedBox(height: 8),
      TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Done')),
    ]);
  }
}
