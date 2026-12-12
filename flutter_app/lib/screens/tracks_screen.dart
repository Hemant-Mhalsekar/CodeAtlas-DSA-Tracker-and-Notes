import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import '../widgets.dart';

List<Json> _maps(Object? list) => ((list as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
int _int(Object? v) => (v as num?)?.toInt() ?? 0;
double _ratio(int a, int b) => b == 0 ? 0 : (a / b).clamp(0, 1).toDouble();

String _deadlineLabel(Map mine) {
  final deadline = mine['deadline'] as String?;
  if (mine['completedAt'] != null) return 'Finished';
  if (deadline == null) return 'Started';
  if (mine['overdue'] == true) return 'Overdue';
  final left = daysBetween(today(), deadline);
  return left <= 0 ? 'Due today' : '${left}d left';
}

// ---- Weekly topic challenge ----

/// This week's topic for everyone: compact card for Revise; tap for the full view.
class WeeklyChallengeCard extends StatefulWidget {
  const WeeklyChallengeCard({super.key});

  @override
  State<WeeklyChallengeCard> createState() => _WeeklyChallengeCardState();
}

class _WeeklyChallengeCardState extends State<WeeklyChallengeCard> {
  Json? _w;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    final cached = api.peek('/weekly-challenge');
    if (cached is Map && _w == null) setState(() => _w = Map<String, dynamic>.from(cached));
    try {
      final r = await api.get('/weekly-challenge');
      if (mounted) setState(() => _w = Map<String, dynamic>.from(r.data as Map));
    } on ApiException {
      // Leave the card out when offline with nothing cached.
    }
  }

  @override
  Widget build(BuildContext context) {
    final w = _w;
    if (w == null) return const SizedBox.shrink();
    final c = context.c;
    final target = _int(w['target']);
    final mine = _int(w['myCount']);
    final joined = w['joined'] == true;
    final topic = Map<String, dynamic>.from(w['topic'] as Map);
    return Surface(
      color: c.hero,
      border: false,
      onTap: () async {
        await push(context, const WeeklyChallengeScreen());
        _load();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.event_available_rounded, size: 16, color: c.heroMuted),
          const SizedBox(width: 6),
          Text('THIS WEEK\'S TOPIC', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: c.heroMuted)),
          const Spacer(),
          Icon(Icons.chevron_right_rounded, color: c.heroMuted),
        ]),
        const SizedBox(height: 6),
        Text('${topic['name']}', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: c.onHero)),
        const SizedBox(height: 4),
        Text(
          joined ? (mine >= target ? 'Done! $mine of $target solved' : '$mine of $target solved · ${w['participants']} joined') : 'Solve $target by Sunday · ${w['participants']} joined',
          style: TextStyle(fontSize: 13, color: c.heroMuted),
        ),
        if (joined) ...[
          const SizedBox(height: 10),
          ProgressLine(_ratio(mine, target), color: c.onHero, track: c.onHero.withValues(alpha: 0.2)),
        ],
      ]),
    );
  }
}

/// The weekly challenge: join, progress, problems to try and the leaderboard.
class WeeklyChallengeScreen extends StatefulWidget {
  const WeeklyChallengeScreen({super.key});

  @override
  State<WeeklyChallengeScreen> createState() => _WeeklyChallengeScreenState();
}

class _WeeklyChallengeScreenState extends State<WeeklyChallengeScreen> {
  Json? _w;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/weekly-challenge', cache: false);
      if (mounted) setState(() => _w = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _join(bool join) async {
    setState(() => _busy = true);
    try {
      final r = await AppScope.read(context).api.post('/weekly-challenge', {'join': join});
      if (mounted) setState(() => _w = Map<String, dynamic>.from(r as Map));
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final w = _w;
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          const BackHeader(title: 'Weekly challenge'),
          Expanded(
            child: w == null
                ? (_error != null
                    ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load the challenge", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load))
                    : const Padding(padding: EdgeInsets.all(20), child: SkeletonList(count: 3, height: 90)))
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: _content(context, c, w)),
                  ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _content(BuildContext context, AppColors c, Json w) {
    final target = _int(w['target']);
    final mine = _int(w['myCount']);
    final joined = w['joined'] == true;
    final topic = Map<String, dynamic>.from(w['topic'] as Map);
    final endsAt = DateTime.tryParse('${w['endsAt']}')?.toLocal();
    final left = endsAt == null ? 0 : endsAt.difference(DateTime.now()).inHours ~/ 24 + 1;
    return [
      Text('${topic['name']}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: -0.5)),
      const SizedBox(height: 6),
      Text('Solve $target ${topic['name']} problems by Sunday · $left day${left == 1 ? '' : 's'} left', style: TextStyle(color: c.ink2)),
      const SizedBox(height: 8),
      Text('${topic['description']}', style: TextStyle(color: c.muted, fontSize: 13.5, height: 1.4)),
      const SizedBox(height: 18),
      if (joined) ...[
        Row(children: [
          Text('$mine of $target', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          const Spacer(),
          if (mine >= target) Text('Done!', style: TextStyle(fontWeight: FontWeight.w700, color: c.easy)),
        ]),
        const SizedBox(height: 8),
        ProgressLine(_ratio(mine, target), color: mine >= target ? c.easy : c.accent),
        const SizedBox(height: 6),
        Align(alignment: Alignment.centerRight, child: TextButton(onPressed: _busy ? null : () => _join(false), child: const Text('Leave'))),
      ] else
        AppButton(label: 'Join this week', icon: Icons.flag_rounded, kind: ButtonKind.accent, busy: _busy, onTap: _busy ? null : () => _join(true)),
      const SizedBox(height: 22),
      const SectionLabel('Try these'),
      const SizedBox(height: 8),
      if (_maps(w['suggestions']).isEmpty)
        Text("You've solved every NeetCode 150 problem in this topic: any other one counts too.", style: TextStyle(color: c.muted))
      else
        Surface(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (final (i, p) in _maps(w['suggestions']).indexed) _problemRow(context, p, first: i == 0),
          ]),
        ),
      const SizedBox(height: 6),
      Text('Any problem in the topic solved this week counts, once it\'s synced from LeetCode or logged.', style: TextStyle(fontSize: 12, color: c.muted)),
      const SizedBox(height: 22),
      SectionLabel('Leaderboard · ${w['participants']} joined'),
      const SizedBox(height: 8),
      if (_maps(w['leaderboard']).isEmpty)
        Text('Nobody has joined yet. Be the first!', style: TextStyle(color: c.muted))
      else
        Surface(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (final (i, r) in _maps(w['leaderboard']).indexed)
              Container(
                decoration: BoxDecoration(
                  color: r['me'] == true ? c.accentSoft : null,
                  border: i == 0 ? null : Border(top: BorderSide(color: c.line)),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                child: Row(children: [
                  SizedBox(width: 22, child: Text('${i + 1}', style: TextStyle(color: c.muted, fontSize: 12.5))),
                  Expanded(
                    child: Text(
                      r['me'] == true ? 'You' : ((r['displayName'] as String?)?.trim().isNotEmpty == true ? r['displayName'] as String : '@${r['username']}'),
                      style: const TextStyle(fontWeight: FontWeight.w600),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  Text('${r['count']}/$target', style: TextStyle(fontWeight: FontWeight.w700, color: r['done'] == true ? c.easy : c.ink)),
                  if (r['done'] == true) ...[const SizedBox(width: 6), Icon(Icons.emoji_events_rounded, size: 16, color: c.easy)],
                ]),
              ),
          ]),
        ),
      const SizedBox(height: 10),
      Text('Last week: ${w['lastTopic']} · Next week: ${w['nextTopic']}', style: TextStyle(fontSize: 12, color: c.muted)),
    ];
  }
}

Widget _problemRow(BuildContext context, Json p, {required bool first, bool? solved, bool highlight = false}) {
  final c = context.c;
  final url = p['url'] as String?;
  return Pressable(
    scale: 0.99,
    onTap: url == null ? null : () => openLink(url),
    child: Container(
      decoration: BoxDecoration(
        color: highlight ? c.accentSoft : null,
        border: first ? null : Border(top: BorderSide(color: c.line)),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Row(children: [
        if (solved != null) ...[
          Icon(solved ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, size: 20, color: solved ? c.easy : c.faint),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: Text('${p['title']}', style: TextStyle(fontSize: 14.5, color: solved == true ? c.ink2 : c.ink), overflow: TextOverflow.ellipsis),
        ),
        const SizedBox(width: 8),
        DiffDot(p['difficulty'] as String?),
        if (p['premium'] == true) ...[const SizedBox(width: 6), Icon(Icons.lock_outline_rounded, size: 14, color: c.muted)],
        if (p['video'] is String) ...[
          const SizedBox(width: 4),
          IconButton(
            onPressed: () => openLink(p['video'] as String),
            icon: Icon(Icons.play_circle_outline_rounded, size: 20, color: c.muted),
            tooltip: 'Video explanation',
            visualDensity: VisualDensity.compact,
          ),
        ],
      ]),
    ),
  );
}

// ---- Topic tracks ----

/// Every skill-map topic as a track: its NeetCode 150 problems, Easy to Hard.
class TracksScreen extends StatefulWidget {
  const TracksScreen({super.key});

  @override
  State<TracksScreen> createState() => _TracksScreenState();
}

class _TracksScreenState extends State<TracksScreen> {
  List<Json>? _tracks;
  String? _error;
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    final query = {'today': today()};
    final cached = api.peek('/tracks', query: query);
    if (cached is Map && _tracks == null) setState(() => _tracks = _maps(cached['tracks']));
    try {
      final r = await api.get('/tracks', query: query);
      if (mounted) setState(() => _tracks = _maps((r.data as Map)['tracks']));
    } on ApiException catch (e) {
      if (mounted && _tracks == null) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final tracks = _tracks;
    final shown = tracks?.where((t) => switch (_filter) {
          'mine' => t['mine'] is Map && (t['mine'] as Map)['completedAt'] == null && _int(t['solved']) < _int(t['total']),
          'done' => _int(t['solved']) >= _int(t['total']),
          _ => true,
        }).toList();
    final groups = <String>[for (final t in shown ?? const <Json>[]) '${t['group']}'].toSet().toList();
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          const BackHeader(title: 'Topic tracks'),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: [
                Text('Master one pattern at a time: each track is that topic\'s NeetCode 150 problems, Easy to Hard.', style: TextStyle(color: c.ink2, height: 1.4)),
                const SizedBox(height: 16),
                const WeeklyChallengeCard(),
                const SizedBox(height: 18),
                Segmented<String>(
                  options: const [('all', 'All'), ('mine', 'In progress'), ('done', 'Finished')],
                  value: _filter,
                  onChanged: (v) => setState(() => _filter = v),
                ),
                const SizedBox(height: 16),
                if (tracks == null)
                  (_error != null
                      ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load tracks", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load))
                      : const SkeletonList(count: 5, height: 84))
                else if (shown!.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 28),
                    child: Text(_filter == 'mine' ? 'No tracks in progress. Open a topic and tap Start track.' : 'No finished tracks yet.', textAlign: TextAlign.center, style: TextStyle(color: c.muted)),
                  )
                else
                  for (final g in groups) ...[
                    SectionLabel(g),
                    for (final t in shown.where((t) => t['group'] == g)) Padding(padding: const EdgeInsets.only(bottom: 10), child: _trackCard(context, t)),
                    const SizedBox(height: 8),
                  ],
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _trackCard(BuildContext context, Json t) {
    final c = context.c;
    final solved = _int(t['solved']);
    final total = _int(t['total']);
    final finished = solved >= total && total > 0;
    final mine = t['mine'] is Map ? t['mine'] as Map : null;
    return Surface(
      onTap: () async {
        await push(context, TrackScreen(id: t['id'] as String, name: t['name'] as String));
        _load();
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text('${t['name']}', style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700))),
          if (finished || mine != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: finished ? c.goodBg : (mine!['overdue'] == true ? c.badBg : c.accentSoft),
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                finished ? 'Finished' : _deadlineLabel(mine!),
                style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: finished ? c.goodInk : (mine!['overdue'] == true ? c.badInk : c.accentInk)),
              ),
            ),
        ]),
        const SizedBox(height: 10),
        ProgressLine(_ratio(solved, total), color: finished ? c.easy : c.accent),
        const SizedBox(height: 6),
        Text('$solved of $total solved', style: TextStyle(fontSize: 12.5, color: c.muted)),
      ]),
    );
  }
}

/// One topic's track: progress, a deadline, the next problem and the full list.
class TrackScreen extends StatefulWidget {
  const TrackScreen({super.key, required this.id, required this.name});
  final String id;
  final String name;

  @override
  State<TrackScreen> createState() => _TrackScreenState();
}

class _TrackScreenState extends State<TrackScreen> {
  Json? _t;
  String? _error;
  bool _busy = false;
  int? _days = 14;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/tracks/${widget.id}', query: {'today': today()}, cache: false);
      if (mounted) setState(() => _t = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    try {
      final r = await AppScope.read(context).api.post('/tracks/${widget.id}', {'days': _days, 'today': today()});
      if (mounted) setState(() => _t = Map<String, dynamic>.from(r as Map));
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _leave() async {
    setState(() => _busy = true);
    try {
      await AppScope.read(context).api.delete('/tracks/${widget.id}');
      await _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final t = _t;
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          BackHeader(title: widget.name),
          Expanded(
            child: t == null
                ? (_error != null
                    ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this track", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load))
                    : const Padding(padding: EdgeInsets.all(20), child: SkeletonList(count: 5, height: 56)))
                : RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: _content(context, c, t)),
                  ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _content(BuildContext context, AppColors c, Json t) {
    final solved = _int(t['solved']);
    final total = _int(t['total']);
    final finished = solved >= total && total > 0;
    final mine = t['mine'] is Map ? t['mine'] as Map : null;
    final problems = _maps(t['problems']);
    final next = problems.where((p) => p['slug'] == t['nextSlug']).firstOrNull;
    final prereqs = _maps(t['prereqs']);
    return [
      Text('${t['group']}'.toUpperCase(), style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: c.muted)),
      const SizedBox(height: 6),
      Text('${t['description']}', style: TextStyle(color: c.ink2, height: 1.4)),
      if (prereqs.isNotEmpty) ...[
        const SizedBox(height: 8),
        Text('Builds on ${prereqs.map((p) => p['name']).join(', ')}', style: TextStyle(fontSize: 12.5, color: c.muted)),
      ],
      const SizedBox(height: 18),
      Row(children: [
        Text('$solved of $total', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
        const Spacer(),
        Text('${(_ratio(solved, total) * 100).round()}%', style: TextStyle(color: c.ink2)),
      ]),
      const SizedBox(height: 8),
      ProgressLine(_ratio(solved, total), color: finished ? c.easy : c.accent),
      const SizedBox(height: 18),
      if (finished)
        Surface(
          color: c.goodBg,
          border: false,
          child: Row(children: [
            Icon(Icons.emoji_events_rounded, color: c.goodInk),
            const SizedBox(width: 10),
            Expanded(child: Text('Track finished. That earns the Pattern master badge.', style: TextStyle(color: c.goodInk, fontWeight: FontWeight.w600))),
          ]),
        )
      else if (mine != null) ...[
        Text(
          mine['deadline'] == null ? 'In progress, no deadline' : (mine['overdue'] == true ? 'Deadline passed (${shortDate(mine['deadline'] as String)})' : 'Finish by ${shortDate(mine['deadline'] as String)} · ${_deadlineLabel(mine)}'),
          style: TextStyle(fontWeight: FontWeight.w600, color: mine['overdue'] == true ? c.badInk : c.accent),
        ),
        const SizedBox(height: 10),
        if (next != null) AppButton(label: 'Next: ${next['title']}', icon: Icons.open_in_new_rounded, kind: ButtonKind.accent, height: 48, onTap: () => openLink(next['url'] as String)),
        Align(alignment: Alignment.center, child: TextButton(onPressed: _busy ? null : _leave, child: const Text('Stop tracking this'))),
      ] else ...[
        const Text('Set yourself a deadline?', style: TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final d in const [7, 14, 30, null]) ChoicePill(label: d == null ? 'No deadline' : '$d days', selected: _days == d, onTap: () => setState(() => _days = d)),
        ]),
        const SizedBox(height: 12),
        AppButton(label: 'Start track', icon: Icons.flag_rounded, kind: ButtonKind.accent, height: 48, busy: _busy, onTap: _busy ? null : _start),
      ],
      const SizedBox(height: 24),
      for (final level in const ['EASY', 'MEDIUM', 'HARD'])
        if (problems.any((p) => p['difficulty'] == level)) ...[
          SectionLabel(difficultyLabel(level)),
          Surface(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (i, p) in problems.where((p) => p['difficulty'] == level).indexed)
                _problemRow(context, p, first: i == 0, solved: p['solved'] == true, highlight: mine != null && p['slug'] == t['nextSlug']),
            ]),
          ),
          const SizedBox(height: 16),
        ],
    ];
  }
}
