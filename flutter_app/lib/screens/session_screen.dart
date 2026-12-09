import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

const _ratings = [('HARD', 'Again'), ('OK', 'OK'), ('EASY', 'Easy')];

/// One flashcard session: the front shows the problem, tap to flip to your notes,
/// then rate it. Swipe left for Again, right for Easy.
class SessionScreen extends StatefulWidget {
  const SessionScreen({super.key, required this.deckId, required this.deckName});
  final String deckId;
  final String deckName;

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen> {
  List<Json>? _cards;
  String? _error;
  int _index = 0;
  bool _flipped = false;
  bool _busy = false;
  int _queued = 0;
  double _drag = 0;
  final Map<String, int> _tally = {'HARD': 0, 'OK': 0, 'EASY': 0};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/revision/cards', query: {'deck': widget.deckId});
      final cards = (((r.data as Map)['cards'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (mounted) setState(() => _cards = cards);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _rate(String rating) async {
    final cards = _cards;
    if (_busy || cards == null || _index >= cards.length) return;
    setState(() => _busy = true);
    try {
      final sent = await AppScope.read(context).api.review(cards[_index]['id'] as String, rating);
      if (!mounted) return;
      setState(() {
        if (!sent) _queued++;
        _tally[rating] = _tally[rating]! + 1;
        _index++;
        _flipped = false;
        _drag = 0;
      });
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cards = _cards;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.deckName),
        actions: [
          if (cards != null && cards.isNotEmpty && _index < cards.length)
            Center(child: Padding(padding: const EdgeInsets.only(right: 16), child: Text('${_index + 1} / ${cards.length}'))),
        ],
      ),
      body: SafeArea(
        child: _error != null
            ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this deck", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            : cards == null
                ? const Center(child: CircularProgressIndicator())
                : cards.isEmpty
                    ? const MessageView(icon: Icons.check_circle_outline_rounded, title: 'Nothing here', body: 'This deck is empty right now.')
                    : _index >= cards.length
                        ? _summary(context)
                        : _card(context, cards),
      ),
    );
  }

  Widget _card(BuildContext context, List<Json> cards) {
    final scheme = Theme.of(context).colorScheme;
    final card = cards[_index];
    final problem = Map<String, dynamic>.from((card['problem'] as Map?) ?? const {});
    final intervals = Map<String, dynamic>.from((card['intervals'] as Map?) ?? const {});
    final hint = _drag < -40 ? 'HARD' : _drag > 40 ? 'EASY' : null;

    return Column(children: [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: LinearProgressIndicator(value: _index / cards.length, minHeight: 4, backgroundColor: scheme.surfaceContainerHighest),
        ),
      ),
      Expanded(
        child: GestureDetector(
          onTap: () => setState(() => _flipped = !_flipped),
          onHorizontalDragUpdate: _flipped ? (d) => setState(() => _drag += d.delta.dx) : null,
          onHorizontalDragEnd: _flipped
              ? (_) {
                  if (_drag < -90) {
                    _rate('HARD');
                  } else if (_drag > 90) {
                    _rate('EASY');
                  } else {
                    setState(() => _drag = 0);
                  }
                }
              : null,
          child: Transform.translate(
            offset: Offset(_drag, 0),
            child: Transform.rotate(
              angle: _drag / 1200,
              child: Container(
                margin: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFF18181E) : Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: hint != null ? difficultyColorOf(context, hint) : scheme.outlineVariant, width: hint != null ? 2 : 1),
                  boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 18, offset: const Offset(0, 6))],
                ),
                clipBehavior: Clip.antiAlias,
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 220),
                  child: _flipped ? _back(context, card, problem) : _front(context, card, problem),
                ),
              ),
            ),
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: _flipped
            ? Row(children: [
                for (final (rating, label) in _ratings) ...[
                  if (rating != 'HARD') const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.tonal(
                      onPressed: _busy ? null : () => _rate(rating),
                      style: FilledButton.styleFrom(
                        backgroundColor: difficultyColorOf(context, _ratingDifficulty(rating)).withValues(alpha: 0.14),
                        foregroundColor: difficultyColorOf(context, _ratingDifficulty(rating)),
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                      child: Column(children: [
                        Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
                        if (intervals[rating] is num)
                          Text(whenLabel((intervals[rating] as num).toInt()), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w400)),
                      ]),
                    ),
                  ),
                ],
              ])
            : FilledButton(
                onPressed: () => setState(() => _flipped = true),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                child: const Text('Show my notes'),
              ),
      ),
    ]);
  }

  String _ratingDifficulty(String rating) => switch (rating) { 'HARD' => 'HARD', 'OK' => 'MEDIUM', _ => 'EASY' };

  Widget _front(BuildContext context, Json card, Json problem) {
    final scheme = Theme.of(context).colorScheme;
    final tags = ((problem['tags'] as List?) ?? const []).cast<String>().take(4).toList();
    final patterns = ((card['patterns'] as List?) ?? const []).cast<String>();
    return Padding(
      key: const ValueKey('front'),
      padding: const EdgeInsets.all(24),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          DifficultyBadge(problem['difficulty'] as String?),
          if (card['favorite'] == true) ...[const SizedBox(width: 8), Icon(Icons.star_rounded, size: 18, color: difficultyColorOf(context, 'MEDIUM'))],
        ]),
        const SizedBox(height: 16),
        Text(problemTitle(problem), textAlign: TextAlign.center, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, height: 1.2)),
        const SizedBox(height: 14),
        Wrap(alignment: WrapAlignment.center, spacing: 6, runSpacing: 6, children: [for (final t in tags) Pill(t)]),
        const SizedBox(height: 28),
        Text(
          patterns.isNotEmpty ? 'Which pattern? Then recall the approach.' : 'How would you solve it? Think it through, then flip.',
          textAlign: TextAlign.center,
          style: TextStyle(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 8),
        Text(
          card['lastReviewedAt'] != null ? 'Last revised ${relativeDay(card['lastReviewedAt'] as String?)}' : 'Never revised',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 12, color: scheme.outline),
        ),
        if (card['hasNote'] != true) ...[
          const SizedBox(height: 12),
          Text('No notes yet for this one', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
        ],
        const SizedBox(height: 24),
        Text('Tap to flip', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
      ]),
    );
  }

  Widget _back(BuildContext context, Json card, Json problem) {
    final scheme = Theme.of(context).colorScheme;
    final patterns = ((card['patterns'] as List?) ?? const []).cast<String>();
    return ListView(
      key: const ValueKey('back'),
      padding: const EdgeInsets.all(18),
      children: [
        Row(children: [
          Expanded(child: Text(problemTitle(problem), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
          if (problem['url'] is String)
            IconButton(onPressed: () => openLink(problem['url'] as String), icon: const Icon(Icons.open_in_new_rounded, size: 20), tooltip: 'Open on LeetCode'),
        ]),
        if (patterns.isNotEmpty) ...[
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [for (final p in patterns) Pill(p, color: scheme.primary)]),
        ],
        const SizedBox(height: 12),
        if (card['hasNote'] == true)
          NoteView(card, collapseCode: true)
        else
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 24),
            child: Text('You haven\'t written notes for this problem. Add them on the website or from the extension on LeetCode.',
                textAlign: TextAlign.center, style: TextStyle(color: scheme.onSurfaceVariant)),
          ),
        const SizedBox(height: 8),
        Text('Swipe left for Again, right for Easy', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
      ],
    );
  }

  Widget _summary(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final total = _tally.values.fold(0, (a, b) => a + b);
    return ListView(padding: const EdgeInsets.all(24), children: [
      const SizedBox(height: 24),
      CircleAvatar(radius: 34, backgroundColor: scheme.primaryContainer, child: Icon(Icons.celebration_rounded, size: 34, color: scheme.primary)),
      const SizedBox(height: 16),
      Text('Deck done!', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 6),
      Text('You revised $total card${total == 1 ? '' : 's'}.', textAlign: TextAlign.center, style: TextStyle(color: scheme.onSurfaceVariant)),
      const SizedBox(height: 20),
      Row(children: [
        for (final (rating, label) in _ratings) ...[
          if (rating != 'HARD') const SizedBox(width: 10),
          Expanded(
            child: Panel(
              color: difficultyColorOf(context, _ratingDifficulty(rating)).withValues(alpha: 0.12),
              child: Column(children: [
                Text('${_tally[rating]}', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: difficultyColorOf(context, _ratingDifficulty(rating)))),
                Text(label, style: const TextStyle(fontSize: 12)),
              ]),
            ),
          ),
        ],
      ]),
      if (_queued > 0) ...[
        const SizedBox(height: 16),
        Text("$_queued rating${_queued == 1 ? '' : 's'} saved on this phone; they'll sync when you're online.",
            textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
      ],
      const SizedBox(height: 24),
      FilledButton(onPressed: () => Navigator.of(context).pop(), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), child: const Text('Back to decks')),
    ]);
  }
}
