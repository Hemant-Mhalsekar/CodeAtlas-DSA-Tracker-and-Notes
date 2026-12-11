import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../widgets.dart';
import 'challenges_screen.dart';
import 'feedback_screen.dart';
import 'focus_screen.dart';
import 'friends_screen.dart';
import 'settings_screen.dart';

const _tierColors = {'bronze': Color(0xFFC07A3E), 'silver': Color(0xFF8C94A6), 'gold': Color(0xFFE0A21B)};

const _achievementIcons = <String, IconData>{
  'trophy': Icons.emoji_events_rounded,
  'check': Icons.check_circle_rounded,
  'flame': Icons.local_fire_department_rounded,
  'mountain': Icons.terrain_rounded,
  'pen': Icons.edit_rounded,
  'notebook': Icons.menu_book_rounded,
  'library': Icons.local_library_rounded,
  'rotate': Icons.replay_rounded,
  'brain': Icons.psychology_rounded,
  'compass': Icons.explore_rounded,
  'target': Icons.track_changes_rounded,
  'map': Icons.map_rounded,
  'award': Icons.workspace_premium_rounded,
  'flag': Icons.flag_rounded,
  'hourglass': Icons.hourglass_bottom_rounded,
  'share': Icons.share_rounded,
  'swords': Icons.sports_martial_arts_rounded,
  'timer': Icons.timer_rounded,
  'users': Icons.group_rounded,
};

/// You: totals, streaks, activity, badges, and the way to friends, challenges and settings.
class YouScreen extends StatefulWidget {
  const YouScreen({super.key});

  @override
  State<YouScreen> createState() => _YouScreenState();
}

class _YouScreenState extends State<YouScreen> {
  Json? _dash;
  Json? _achievements;
  bool _offline = false;
  String? _error;
  int _seenVersion = -1;

  void _reloadIfChanged(AppState app) {
    if (app.dataVersion == _seenVersion) return;
    _seenVersion = app.dataVersion;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    if (_dash == null) {
      final d = api.peek('/stats/dashboard');
      final a = api.peek('/achievements');
      if (d is Map) {
        setState(() {
          _dash = Map<String, dynamic>.from(d);
          if (a is Map) _achievements = Map<String, dynamic>.from(a);
        });
      }
    }
    try {
      final results = await Future.wait([
        api.get('/stats/dashboard'),
        api.get('/achievements').then<ApiResult<dynamic>?>((r) => r, onError: (_) => null),
      ]);
      if (!mounted) return;
      setState(() {
        _dash = Map<String, dynamic>.from(results[0]!.data as Map);
        final a = results[1]?.data;
        if (a is Map) _achievements = Map<String, dynamic>.from(a);
        _offline = results[0]!.fromCache;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted && _dash == null) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    _reloadIfChanged(app);
    final c = context.c;
    final dash = _dash;
    final user = app.user ?? const {};
    final name = (user['displayName'] as String?)?.trim().isNotEmpty == true ? user['displayName'] as String : app.firstName;
    final linked = user['leetcodeUsername'] != null;

    final children = <Widget>[
      Padding(
        padding: const EdgeInsets.only(bottom: 18),
        child: Row(children: [
          Container(
            width: 58,
            height: 58,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: c.accentSoft, shape: BoxShape.circle),
            child: Text(name.isEmpty ? '?' : name.characters.first.toUpperCase(), style: TextStyle(fontSize: 23, fontWeight: FontWeight.w700, color: c.accentInk)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -0.4)),
              const SizedBox(height: 2),
              Text('@${user['username'] ?? ''}${linked ? ' · LeetCode linked' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: c.muted)),
            ]),
          ),
          CircleButton(icon: Icons.settings_outlined, tooltip: 'Settings', badge: app.update != null, onTap: () => push(context, const SettingsScreen())),
        ]),
      ),
      if (_offline) const OfflineNote(),
    ];

    if (dash == null && _error == null) {
      children.addAll(const [Skeleton(height: 150), SizedBox(height: 12), Skeleton(height: 70), SizedBox(height: 12), Skeleton(height: 150)]);
    } else if (dash == null) {
      children.add(MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your progress", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load)));
    } else {
      var i = 0;
      children.addAll([
        Appear(index: i++, child: _totals(context, dash)),
        const SizedBox(height: 12),
        Appear(index: i++, child: _streaks(context, dash)),
        const SizedBox(height: 12),
        Appear(
          index: i++,
          child: Surface(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Last 16 weeks', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
              const SizedBox(height: 12),
              Heatmap(((dash['heatmap'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList()),
            ]),
          ),
        ),
      ]);
    }

    final earned = _achievements?['earned'];
    final total = _achievements?['total'];
    children.addAll([
      const SizedBox(height: 12),
      Appear(
        index: 4,
        child: Surface(
          padding: EdgeInsets.zero,
          child: Column(children: [
            _link(context, Icons.group_outlined, 'Friends & leaderboard', 'Compare progress, see what friends solved', () => push(context, const FriendsScreen()), first: true),
            _link(context, Icons.flag_outlined, 'Challenges', 'Race friends to a target', () => push(context, const ChallengesScreen())),
            _link(context, Icons.workspace_premium_outlined, 'Badges', earned == null ? 'Your achievements' : '$earned of $total earned',
                _achievements == null ? null : () => push(context, AchievementsScreen(data: _achievements!))),
            _link(context, Icons.timer_outlined, 'Focus timer', 'Timed practice sessions', () => push(context, const FocusScreen())),
            _link(context, Icons.feedback_outlined, 'Send feedback', 'Report a bug, suggest an idea', () => push(context, const FeedbackScreen())),
          ]),
        ),
      ),
    ]);

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 32), children: children),
      ),
    );
  }

  Widget _link(BuildContext context, IconData icon, String title, String sub, VoidCallback? onTap, {bool first = false}) {
    final c = context.c;
    return Pressable(
      scale: 0.99,
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
        decoration: BoxDecoration(border: first ? null : Border(top: BorderSide(color: c.line))),
        child: Row(children: [
          Icon(icon, color: c.accent, size: 22),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(sub, style: TextStyle(fontSize: 12, color: c.muted)),
            ]),
          ),
          Icon(Icons.chevron_right_rounded, color: c.faint),
        ]),
      ),
    );
  }

  Widget _totals(BuildContext context, Json dash) {
    final c = context.c;
    final totals = Map<String, dynamic>.from((dash['totals'] as Map?) ?? const {});
    int n(String k) => (totals[k] as num?)?.toInt() ?? 0;
    final total = n('total');
    final thisWeek = (dash['thisWeek'] as num?)?.toInt() ?? 0;
    return Surface(
      padding: const EdgeInsets.all(18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CountUp(total, style: const TextStyle(fontSize: 40, fontWeight: FontWeight.w800, letterSpacing: -1, height: 1)),
              const SizedBox(height: 6),
              Text('problems solved', style: TextStyle(fontSize: 13, color: c.muted)),
            ]),
          ),
          Text(thisWeek > 0 ? '+$thisWeek this week' : 'None this week yet', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: thisWeek > 0 ? c.easy : c.muted)),
        ]),
        const SizedBox(height: 16),
        if (total > 0)
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: SizedBox(
              height: 8,
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: 0.0, end: 1.0),
                duration: const Duration(milliseconds: 700),
                curve: Curves.easeOutCubic,
                builder: (context, t, _) => Row(children: [
                  for (final d in ['EASY', 'MEDIUM', 'HARD'])
                    if (n(d.toLowerCase()) > 0)
                      Expanded(
                        flex: n(d.toLowerCase()),
                        child: Padding(
                          padding: const EdgeInsets.only(right: 2),
                          child: FractionallySizedBox(alignment: Alignment.centerLeft, widthFactor: t, child: Container(color: c.difficulty(d))),
                        ),
                      ),
                ]),
              ),
            ),
          ),
        const SizedBox(height: 10),
        Row(children: [
          for (final (d, label) in const [('EASY', 'Easy'), ('MEDIUM', 'Medium'), ('HARD', 'Hard')]) ...[
            DiffDot(d, label: false),
            const SizedBox(width: 5),
            Text('$label ${n(d.toLowerCase())}', style: TextStyle(fontSize: 12, color: c.ink2)),
            const SizedBox(width: 14),
          ],
        ]),
      ]),
    );
  }

  Widget _streaks(BuildContext context, Json dash) {
    final c = context.c;
    final s = Map<String, dynamic>.from((dash['streaks'] as Map?) ?? const {});
    Widget tile(Widget value, String label) => Expanded(
          child: Surface(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [value, Text(label, style: TextStyle(fontSize: 12, color: c.muted))]),
          ),
        );
    const big = TextStyle(fontSize: 20, fontWeight: FontWeight.w800);
    return Row(children: [
      tile(CountUp((s['current'] as num?)?.toInt() ?? 0, style: big), 'current streak'),
      const SizedBox(width: 10),
      tile(CountUp((s['longest'] as num?)?.toInt() ?? 0, style: big), 'best streak'),
      const SizedBox(width: 10),
      tile(Text(_achievements == null ? '–' : '${_achievements!['earned']}/${_achievements!['total']}', style: big), 'badges'),
    ]);
  }
}

/// Every badge: earned first, then the closest to done.
class AchievementsScreen extends StatelessWidget {
  const AchievementsScreen({super.key, required this.data});
  final Json data;

  double _pct(Json a) {
    final p = (a['progress'] as Map?) ?? const {};
    final t = (p['target'] as num?) ?? 0;
    return t <= 0 ? 0 : ((p['current'] as num?) ?? 0) / t;
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final all = ((data['achievements'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList()
      ..sort((a, b) {
        if (a['earned'] == true && b['earned'] == true) return '${b['earnedAt']}'.compareTo('${a['earnedAt']}');
        if (a['earned'] == true) return -1;
        if (b['earned'] == true) return 1;
        return _pct(b).compareTo(_pct(a));
      });
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          BackHeader(title: 'Badges', actions: [Text('${data['earned']} of ${data['total']}', style: TextStyle(color: c.muted, fontWeight: FontWeight.w600))]),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 32),
              itemCount: all.length,
              separatorBuilder: (context, i) => const SizedBox(height: 10),
              itemBuilder: (context, i) => Appear(index: i, child: _row(context, all[i])),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _row(BuildContext context, Json a) {
    final c = context.c;
    final earned = a['earned'] == true;
    final color = _tierColors[a['tier']] ?? c.accent;
    final p = (a['progress'] as Map?) ?? const {};
    return Surface(
      padding: const EdgeInsets.all(14),
      child: Row(children: [
        Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(color: earned ? color.withValues(alpha: 0.16) : c.sunken, shape: BoxShape.circle),
          child: Icon(_achievementIcons[a['icon']] ?? Icons.star_rounded, size: 21, color: earned ? color : c.faint),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${a['name']}', style: TextStyle(fontWeight: FontWeight.w600, color: earned ? c.ink : c.ink2)),
            const SizedBox(height: 2),
            Text('${a['description']}', style: TextStyle(fontSize: 12, color: c.muted)),
            if (!earned) ...[
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: ProgressLine(_pct(a), color: color, height: 4)),
                const SizedBox(width: 8),
                Text('${p['current'] ?? 0}/${p['target'] ?? 0}', style: TextStyle(fontSize: 11, color: c.muted)),
              ]),
            ],
          ]),
        ),
        if (earned) Icon(Icons.check_circle_rounded, size: 20, color: color),
      ]),
    );
  }
}
