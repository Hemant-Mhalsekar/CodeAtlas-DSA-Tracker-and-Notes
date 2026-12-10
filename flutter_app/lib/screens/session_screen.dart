import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import '../widgets.dart';
import 'note_screen.dart';

const _ratings = [('HARD', 'Again'), ('OK', 'Okay'), ('EASY', 'Easy')];

/// A flashcard session: the front names the problem, tap to flip to your notes, then rate it.
/// After flipping you can also swipe: left for Again, right for Easy.
class SessionScreen extends StatefulWidget {
  const SessionScreen({super.key, required this.deckId, required this.deckName});
  final String deckId;
  final String deckName;

  @override
  State<SessionScreen> createState() => _SessionScreenState();
}

class _SessionScreenState extends State<SessionScreen> with SingleTickerProviderStateMixin {
  List<Json>? _cards;
  String? _error;
  int _index = 0;
  int _queued = 0;
  double _drag = 0;
  final Map<String, int> _tally = {'HARD': 0, 'OK': 0, 'EASY': 0};
  late final AnimationController _flip = AnimationController(vsync: this, duration: const Duration(milliseconds: 420));

  bool get _flipped => _flip.value >= 0.5;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _flip.dispose();
    super.dispose();
  }

  List<Json> _parse(Object? data) => (((data as Map?)?['cards'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    final query = {'deck': widget.deckId};
    final cached = api.peek('/revision/cards', query: query);
    if (cached != null && _cards == null) setState(() => _cards = _parse(cached));
    try {
      final r = await api.get('/revision/cards', query: query);
      // Don't reshuffle the deck under someone who already started.
      if (mounted && _index == 0 && !_flipped) setState(() => _cards = _parse(r.data));
    } on ApiException catch (e) {
      if (mounted && _cards == null) setState(() => _error = e.message);
    }
  }

  void _toggleFlip() {
    HapticFeedback.lightImpact();
    if (_flipped) {
      _flip.reverse();
    } else {
      _flip.forward();
    }
    setState(() {});
  }

  /// Moves on at once; the rating is sent in the background (and queued if offline).
  void _rate(String rating) {
    final cards = _cards;
    if (cards == null || _index >= cards.length) return;
    HapticFeedback.mediumImpact();
    final card = cards[_index];
    final app = AppScope.read(context);
    setState(() {
      _tally[rating] = _tally[rating]! + 1;
      _index++;
      _drag = 0;
    });
    _flip.value = 0;
    app.api.review(card['id'] as String, rating).then((sent) {
      if (!sent && mounted) setState(() => _queued++);
      if (_cards != null && _index >= _cards!.length) app.dataChanged();
    }).catchError((Object e) {
      if (mounted) toast(context, e is ApiException ? e.message : "Couldn't save that rating.");
    });
  }

  @override
  Widget build(BuildContext context) {
    final cards = _cards;
    final c = context.c;
    final total = cards?.length ?? 0;
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
            child: Row(children: [
              CircleButton(icon: Icons.close_rounded, tooltip: 'Close', onTap: () => Navigator.of(context).maybePop()),
              const SizedBox(width: 12),
              Expanded(child: ProgressLine(total == 0 ? 0 : _index / total, height: 6)),
              const SizedBox(width: 12),
              Text(total == 0 ? '' : '${math.min(_index + 1, total)} / $total', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: c.muted)),
            ]),
          ),
          Expanded(
            child: _error != null
                ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this deck", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load))
                : cards == null
                    ? const Padding(padding: EdgeInsets.all(20), child: Skeleton(height: 520, radius: 24))
                    : cards.isEmpty
                        ? const MessageView(icon: Icons.check_circle_outline_rounded, title: 'Nothing here', body: 'This deck is empty right now.')
                        : _index >= cards.length
                            ? _summary(context)
                            : _cardArea(context, cards[_index]),
          ),
        ]),
      ),
    );
  }

  Widget _cardArea(BuildContext context, Json card) {
    final c = context.c;
    final intervals = Map<String, dynamic>.from((card['intervals'] as Map?) ?? const {});
    final hint = _drag < -40 ? 'HARD' : _drag > 40 ? 'EASY' : null;
    return Column(children: [
      Expanded(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
          child: GestureDetector(
            onTap: _toggleFlip,
            onHorizontalDragUpdate: (d) {
              if (_flipped) setState(() => _drag += d.delta.dx);
            },
            onHorizontalDragEnd: (_) {
              if (!_flipped) return;
              if (_drag < -90) {
                _rate('HARD');
              } else if (_drag > 90) {
                _rate('EASY');
              } else {
                setState(() => _drag = 0);
              }
            },
            child: TweenAnimationBuilder<double>(
              tween: Tween(begin: 0.0, end: _drag),
              duration: const Duration(milliseconds: 90),
              builder: (context, drag, child) => Transform.translate(
                offset: Offset(drag, 0),
                child: Transform.rotate(angle: drag / 1400, child: child),
              ),
              child: AnimatedBuilder(
                animation: _flip,
                builder: (context, _) {
                  final t = Curves.easeInOutCubic.transform(_flip.value);
                  final angle = t * math.pi;
                  final showBack = t >= 0.5;
                  return Transform(
                    alignment: Alignment.center,
                    transform: Matrix4.identity()
                      ..setEntry(3, 2, 0.0012)
                      ..rotateY(angle),
                    child: Transform(
                      alignment: Alignment.center,
                      transform: showBack ? (Matrix4.identity()..rotateY(math.pi)) : Matrix4.identity(),
                      child: _cardFace(context, card, back: showBack, hint: hint),
                    ),
                  );
                },
              ),
            ),
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 200),
          child: _flipped
              ? Column(key: const ValueKey('rate'), mainAxisSize: MainAxisSize.min, children: [
                  Text('How well did you remember it?', style: TextStyle(fontSize: 13, color: c.muted)),
                  const SizedBox(height: 10),
                  Row(children: [
                    for (final (rating, label) in _ratings) ...[
                      if (rating != 'HARD') const SizedBox(width: 10),
                      Expanded(child: _rateButton(context, rating, label, intervals[rating])),
                    ],
                  ]),
                ])
              : AppButton(key: const ValueKey('show'), label: 'Show my notes', onTap: _toggleFlip),
        ),
      ),
    ]);
  }

  Widget _rateButton(BuildContext context, String rating, String label, Object? days) {
    final c = context.c;
    final (bg, fg, border, subColor) = switch (rating) {
      'HARD' => (c.surface, c.hard, c.badBg, c.muted),
      'EASY' => (c.ink, c.bg, c.ink, c.bg.withValues(alpha: 0.7)),
      _ => (c.surface, c.ink, c.line, c.muted),
    };
    return Pressable(
      onTap: () => _rate(rating),
      child: Container(
        height: 60,
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(16), border: Border.all(color: border)),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Text(label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: fg)),
          if (days is num) Text(whenLabel(days.toInt()), style: TextStyle(fontSize: 11, color: subColor)),
        ]),
      ),
    );
  }

  Widget _cardFace(BuildContext context, Json card, {required bool back, String? hint}) {
    final c = context.c;
    final problem = Map<String, dynamic>.from((card['problem'] as Map?) ?? const {});
    final tags = {...((card['topics'] as List?) ?? const []).whereType<String>(), ...((card['patterns'] as List?) ?? const []).whereType<String>()}.take(3).toList();
    final hintColor = hint == null ? null : c.difficulty(hint);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 150),
      width: double.infinity,
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: hintColor ?? c.line, width: hintColor == null ? 1 : 2),
      ),
      clipBehavior: Clip.antiAlias,
      child: back
          ? ListView(padding: const EdgeInsets.all(22), children: [
              Row(children: [
                Expanded(child: Text(problemTitle(problem), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
                IconButton(
                  tooltip: 'Open full notes',
                  onPressed: () => push(context, NoteScreen(id: card['id'] as String, initial: card)),
                  icon: Icon(Icons.open_in_full_rounded, size: 20, color: c.muted),
                ),
              ]),
              const SizedBox(height: 10),
              if (card['hasNote'] == true)
                NoteView(card, collapseCode: true)
              else
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 24),
                  child: Text("No notes for this one yet. Add them from the note page or on LeetCode with the extension.", style: TextStyle(color: c.muted)),
                ),
              const SizedBox(height: 14),
              Text('Swipe left for Again, right for Easy', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: c.faint)),
            ])
          : Padding(
              padding: const EdgeInsets.all(22),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  DiffDot(problem['difficulty'] as String?),
                  const Spacer(),
                  if (card['favorite'] == true) Icon(Icons.star_rounded, size: 18, color: c.medium),
                ]),
                const Spacer(),
                Text(problemTitle(problem), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: -0.5, height: 1.2)),
                const SizedBox(height: 14),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final t in tags)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(color: c.accentSoft, borderRadius: BorderRadius.circular(12)),
                      child: Text(t, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: c.accentInk)),
                    ),
                ]),
                const Spacer(),
                Text('How would you solve it? Recall the approach and the complexity, then tap to check.', style: TextStyle(fontSize: 15, height: 1.45, color: c.ink2)),
                const SizedBox(height: 12),
                Text(
                  card['lastReviewedAt'] != null ? 'Last revised ${relativeDay(card['lastReviewedAt'] as String?)}' : 'First time revising',
                  style: TextStyle(fontSize: 12, color: c.muted),
                ),
              ]),
            ),
    );
  }

  Widget _summary(BuildContext context) {
    final c = context.c;
    final total = _tally.values.fold(0, (a, b) => a + b);
    return ListView(padding: const EdgeInsets.all(24), children: [
      const SizedBox(height: 32),
      Appear(
        child: Center(
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0.4, end: 1.0),
            duration: const Duration(milliseconds: 600),
            curve: Curves.elasticOut,
            builder: (context, s, child) => Transform.scale(scale: s, child: child),
            child: Container(
              width: 76,
              height: 76,
              decoration: BoxDecoration(color: c.accentSoft, shape: BoxShape.circle),
              child: Icon(Icons.celebration_rounded, size: 36, color: c.accent),
            ),
          ),
        ),
      ),
      const SizedBox(height: 18),
      const Appear(index: 1, child: Text('Deck done!', textAlign: TextAlign.center, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.5))),
      const SizedBox(height: 6),
      Appear(index: 2, child: Text('You revised $total card${total == 1 ? '' : 's'}.', textAlign: TextAlign.center, style: TextStyle(color: c.muted))),
      const SizedBox(height: 24),
      Appear(
        index: 3,
        child: Row(children: [
          for (final (rating, label) in _ratings) ...[
            if (rating != 'HARD') const SizedBox(width: 10),
            Expanded(
              child: Surface(
                child: Column(children: [
                  CountUp(_tally[rating]!, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: rating == 'OK' ? c.ink : c.difficulty(rating))),
                  Text(label, style: TextStyle(fontSize: 12, color: c.muted)),
                ]),
              ),
            ),
          ],
        ]),
      ),
      if (_queued > 0) ...[
        const SizedBox(height: 16),
        Text("$_queued rating${_queued == 1 ? '' : 's'} saved on this phone; they'll sync when you're online.",
            textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: c.muted)),
      ],
      const SizedBox(height: 28),
      AppButton(label: 'Done', onTap: () => Navigator.of(context).pop()),
    ]);
  }
}
