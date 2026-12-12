import 'package:material_ui/material_ui.dart';

import '../ai_coach.dart';
import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../widgets.dart';
import 'companies_screen.dart';
import 'quiz_screen.dart';
import 'session_screen.dart';
import 'tracks_screen.dart';
import 'shell.dart';

/// Revise: the due queue, decks, quizzes, patterns and interview prep.
class ReviseScreen extends StatefulWidget {
  const ReviseScreen({super.key});

  @override
  State<ReviseScreen> createState() => _ReviseScreenState();
}

class _ReviseScreenState extends State<ReviseScreen> {
  Json? _data;
  bool _offline = false;
  String? _error;
  int _seenVersion = -1;
  bool _prefetched = false;

  void _reloadIfChanged(AppState app) {
    if (app.dataVersion == _seenVersion) return;
    _seenVersion = app.dataVersion;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    if (_data == null) {
      final cached = api.peek('/revision/decks');
      if (cached is Map) setState(() => _data = Map<String, dynamic>.from(cached));
    }
    try {
      final r = await api.get('/revision/decks');
      if (!mounted) return;
      setState(() {
        _data = Map<String, dynamic>.from(r.data as Map);
        _offline = r.fromCache;
        _error = null;
      });
      _prefetch(api);
    } on ApiException catch (e) {
      if (mounted && _data == null) setState(() => _error = e.message);
    }
  }

  /// Quietly saves the main decks on the phone, so they open instantly and work offline.
  Future<void> _prefetch(ApiClient api) async {
    if (_prefetched) return;
    _prefetched = true;
    for (final d in ['due', 'hard', 'favorites', 'all']) {
      try {
        await api.get('/revision/cards', query: {'deck': d});
      } catch (_) {
        return;
      }
    }
  }

  List<Json> _list(String key) => ((_data?[key] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  int _count(String id) => (_list('main').firstWhere((d) => d['id'] == id, orElse: () => const {})['count'] as num?)?.toInt() ?? 0;

  void _open(String id, String name) => push(context, SessionScreen(deckId: id, deckName: name));

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    _reloadIfChanged(app);
    final c = context.c;
    final data = _data;

    final children = <Widget>[
      const ScreenTitle('Revise', trailing: AvatarButton()),
      if (_offline) OfflineNote(pending: app.api.pendingReviews),
    ];

    if (data == null && _error == null) {
      children.addAll(const [Skeleton(height: 150, radius: 22), SizedBox(height: 16), SkeletonList(count: 3, height: 50)]);
    } else if (data == null) {
      children.add(MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your decks", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load)));
    } else if ((data['total'] as num? ?? 0) == 0) {
      children.add(const MessageView(
        icon: Icons.style_outlined,
        title: 'No problems yet',
        body: 'Solve problems on LeetCode with the CodeAtlas extension, or log them with the + button. They turn into flashcards here.',
      ));
    } else {
      final due = _count('due');
      var i = 0;
      children.addAll([
        Appear(index: i++, child: _hero(context, due)),
        const SizedBox(height: 12),
        Appear(index: i++, child: const WeeklyChallengeCard()),
        const SizedBox(height: 22),
        Appear(
          index: i++,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const SectionLabel('Decks'),
            Surface(
              padding: EdgeInsets.zero,
              child: Column(children: [
                for (final (n, (id, name)) in const [('hard', 'Needs work'), ('favorites', 'Favourites'), ('all', 'Everything')].indexed)
                  _deckRow(context, id, name, _count(id), first: n == 0),
              ]),
            ),
          ]),
        ),
        const SizedBox(height: 22),
        Appear(index: i++, child: _quizzes(context)),
        const SizedBox(height: 10),
        Appear(
          index: i++,
          child: Surface(
            onTap: () => showMistakeCoach(context),
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            child: Row(children: [
              Icon(Icons.auto_awesome_rounded, color: c.accent, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Mistake coach', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text('AI looks at the mistakes you tagged', style: TextStyle(fontSize: 12, color: c.muted)),
                ]),
              ),
              Icon(Icons.chevron_right_rounded, color: c.faint),
            ]),
          ),
        ),
        if (_list('topics').isNotEmpty) ...[const SizedBox(height: 22), Appear(index: i++, child: _chips(context, 'By pattern', _list('topics')))],
        if (_list('mistakes').isNotEmpty) ...[const SizedBox(height: 22), Appear(index: i++, child: _chips(context, 'By mistake', _list('mistakes')))],
        const SizedBox(height: 22),
        Appear(
          index: i++,
          child: Surface(
            onTap: () => push(context, const CompaniesScreen()),
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            child: Row(children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(11)),
                child: Icon(Icons.business_center_outlined, size: 20, color: c.ink),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Interview prep', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text('Problems asked at each company', style: TextStyle(fontSize: 12, color: c.muted)),
                ]),
              ),
              Icon(Icons.chevron_right_rounded, color: c.faint),
            ]),
          ),
        ),
        const SizedBox(height: 10),
        Appear(
          index: i++,
          child: Surface(
            onTap: () => push(context, const TracksScreen()),
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            child: Row(children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(11)),
                child: Icon(Icons.route_rounded, size: 20, color: c.ink),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Topic tracks', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text('Master one pattern at a time, Easy to Hard', style: TextStyle(fontSize: 12, color: c.muted)),
                ]),
              ),
              Icon(Icons.chevron_right_rounded, color: c.faint),
            ]),
          ),
        ),
        const SizedBox(height: 14),
        Text('${data['withNotes']} of ${data['total']} problems have notes · decks work offline',
            textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: c.muted)),
      ]);
    }

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 32), children: children),
      ),
    );
  }

  Widget _hero(BuildContext context, int due) {
    final c = context.c;
    final none = due == 0;
    return Pressable(
      onTap: () => _open(none ? 'all' : 'due', none ? 'Everything' : 'Due now'),
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: c.accent, borderRadius: BorderRadius.circular(22)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                CountUp(due, style: const TextStyle(fontSize: 42, fontWeight: FontWeight.w800, letterSpacing: -1, height: 1, color: Colors.white)),
                const SizedBox(height: 6),
                Text(none ? 'Nothing due. Nice!' : 'problem${due == 1 ? '' : 's'} due today',
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white)),
              ]),
            ),
            Icon(Icons.style_outlined, size: 40, color: Colors.white.withValues(alpha: 0.7)),
          ]),
          const SizedBox(height: 16),
          Container(
            height: 46,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
            child: Text(none ? 'Practise anyway' : 'Start · about ${(due * 1.2).ceil()} min',
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF17171A))),
          ),
        ]),
      ),
    );
  }

  Widget _deckRow(BuildContext context, String id, String name, int count, {required bool first}) {
    final c = context.c;
    return Pressable(
      scale: 0.99,
      onTap: count == 0 ? null : () => _open(id, name),
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 13, 12, 13),
        decoration: BoxDecoration(border: first ? null : Border(top: BorderSide(color: c.line))),
        child: Row(children: [
          Expanded(child: Text(name, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: count == 0 ? c.faint : c.ink))),
          Text('$count', style: TextStyle(fontSize: 14, color: c.muted)),
          const SizedBox(width: 6),
          Icon(Icons.chevron_right_rounded, color: c.faint),
        ]),
      ),
    );
  }

  Widget _quizzes(BuildContext context) {
    final c = context.c;
    Widget tile(QuizMode mode, String label) => Expanded(
          child: Surface(
            onTap: () => push(context, QuizScreen(mode: mode)),
            padding: const EdgeInsets.fromLTRB(12, 14, 12, 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(mode.icon, color: c.accent, size: 22),
              const SizedBox(height: 10),
              Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.3)),
            ]),
          ),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionLabel('Quiz yourself'),
      IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          tile(QuizMode.pattern, 'Which pattern?'),
          const SizedBox(width: 10),
          tile(QuizMode.complexity, 'Complexity'),
          const SizedBox(width: 10),
          tile(QuizMode.mistake, 'Past mistakes'),
        ]),
      ),
    ]);
  }

  Widget _chips(BuildContext context, String title, List<Json> decks) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionLabel(title),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final d in decks.take(12))
          ChoicePill(label: '${d['name']}', trailing: '${d['count']}', selected: false, onTap: () => _open(d['id'] as String, d['name'] as String)),
      ]),
    ]);
  }
}
