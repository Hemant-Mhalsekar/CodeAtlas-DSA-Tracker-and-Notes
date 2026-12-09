import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';
import 'challenges_screen.dart';
import 'companies_screen.dart';
import 'focus_screen.dart';
import 'friends_screen.dart';
import 'reminders_screen.dart';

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

/// Totals, streaks, the heatmap, achievements and app settings.
class ProgressScreen extends StatefulWidget {
  const ProgressScreen({super.key});

  @override
  State<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends State<ProgressScreen> {
  Json? _dash;
  Json? _achievements;
  bool _offline = false;
  String? _error;
  bool _showAll = false;

  @override
  void initState() {
    super.initState();
  }

  /// Reloads when the app's data changed somewhere else (a solve was logged, a note edited).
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
    try {
      final dash = await api.get('/stats/dashboard');
      ApiResult<dynamic>? ach;
      try {
        ach = await api.get('/achievements');
      } on ApiException {
        ach = null;
      }
      if (!mounted) return;
      setState(() {
        _dash = Map<String, dynamic>.from(dash.data as Map);
        _achievements = ach == null ? null : Map<String, dynamic>.from(ach.data as Map);
        _offline = dash.fromCache;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _signOut() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Sign out?'),
        content: const Text('Your notes stay safe in your account. Anything saved for offline use is removed from this phone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sign out')),
        ],
      ),
    );
    if (ok == true && mounted) await AppScope.read(context).signOut();
  }

  @override
  Widget build(BuildContext context) {
    _reloadIfChanged(AppScope.of(context));
    final app = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final dash = _dash;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: [
            const ScreenTitle('Progress'),
            if (_offline) OfflineNote(pending: app.api.pendingReviews),
            if (dash == null && _error == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else if (dash == null)
              MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your progress", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            else ...[
              _totals(context, dash),
              const SizedBox(height: 12),
              _streaks(context, dash),
              const SizedBox(height: 12),
              Panel(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Last 16 weeks', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 10),
                  Heatmap(((dash['heatmap'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList()),
                ]),
              ),
              if (_achievements != null) ...[const SizedBox(height: 12), _achievementsPanel(context, _achievements!)],
            ],
            const SizedBox(height: 24),
            Text('MORE', style: TextStyle(fontSize: 11.5, letterSpacing: 0.8, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant)),
            const SizedBox(height: 8),
            Panel(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(children: [
                _link(context, Icons.group_rounded, 'Friends & leaderboard', 'Compare progress, see what friends solved', const FriendsScreen()),
                _link(context, Icons.flag_rounded, 'Challenges', 'Race friends to a target', const ChallengesScreen()),
                _link(context, Icons.business_rounded, 'Company prep', 'Problems asked at each company', const CompaniesScreen()),
                _link(context, Icons.timer_outlined, 'Focus timer', 'Timed practice sessions', const FocusScreen()),
                _link(context, Icons.notifications_active_outlined, 'Reminders & widget', 'Daily revision nudge, home-screen widget', const RemindersScreen()),
              ]),
            ),
            const SizedBox(height: 24),
            Text('SETTINGS', style: TextStyle(fontSize: 11.5, letterSpacing: 0.8, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant)),
            const SizedBox(height: 8),
            Panel(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                  child: Row(children: [
                    const Expanded(child: Text('Theme')),
                    SegmentedButton<ThemeMode>(
                      showSelectedIcon: false,
                      style: const ButtonStyle(visualDensity: VisualDensity.compact),
                      segments: const [
                        ButtonSegment(value: ThemeMode.system, label: Text('Auto')),
                        ButtonSegment(value: ThemeMode.light, label: Text('Light')),
                        ButtonSegment(value: ThemeMode.dark, label: Text('Dark')),
                      ],
                      selected: {app.themeMode},
                      onSelectionChanged: (s) => app.setTheme(s.first),
                    ),
                  ]),
                ),
                ListTile(
                  leading: const Icon(Icons.public_rounded),
                  title: const Text('Open the website'),
                  subtitle: const Text('Plan problems, edit notes and see everything'),
                  onTap: () => openLink(websiteUrl),
                ),
                ListTile(
                  leading: Icon(Icons.logout_rounded, color: scheme.error),
                  title: Text('Sign out', style: TextStyle(color: scheme.error)),
                  subtitle: Text(app.user?['email'] as String? ?? ''),
                  onTap: _signOut,
                ),
              ]),
            ),
            const SizedBox(height: 16),
            Text('CodeAtlas for Android · ${appVersion == 'dev' ? 'dev build' : 'v$appVersion'}', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
          ],
        ),
      ),
    );
  }

  Widget _link(BuildContext context, IconData icon, String title, String subtitle, Widget screen) => ListTile(
        leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
        title: Text(title),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen)),
      );

  Widget _totals(BuildContext context, Json dash) {
    final scheme = Theme.of(context).colorScheme;
    final totals = Map<String, dynamic>.from((dash['totals'] as Map?) ?? const {});
    int n(String k) => (totals[k] as num?)?.toInt() ?? 0;
    final total = n('total');
    final thisWeek = (dash['thisWeek'] as num?)?.toInt() ?? 0;
    final lastWeek = (dash['lastWeek'] as num?)?.toInt() ?? 0;
    final diff = thisWeek - lastWeek;
    return Panel(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('$total', style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800, height: 1)),
          const SizedBox(width: 8),
          Padding(padding: const EdgeInsets.only(bottom: 3), child: Text('solved', style: TextStyle(color: scheme.onSurfaceVariant))),
          const Spacer(),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text('$thisWeek this week', style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(
              diff == 0 ? 'same as last week' : '${diff > 0 ? '+' : ''}$diff vs last week',
              style: TextStyle(fontSize: 12, color: diff > 0 ? difficultyColorOf(context, 'EASY') : scheme.onSurfaceVariant),
            ),
          ]),
        ]),
        const SizedBox(height: 14),
        if (total > 0)
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: SizedBox(
              height: 8,
              child: Row(children: [
                for (final d in ['EASY', 'MEDIUM', 'HARD'])
                  if (n(d.toLowerCase()) > 0) Expanded(flex: n(d.toLowerCase()), child: Container(color: difficultyColorOf(context, d))),
              ]),
            ),
          ),
        const SizedBox(height: 10),
        Row(children: [
          for (final d in ['EASY', 'MEDIUM', 'HARD']) ...[
            Container(width: 8, height: 8, decoration: BoxDecoration(color: difficultyColorOf(context, d), shape: BoxShape.circle)),
            const SizedBox(width: 5),
            Text('${difficultyLabel(d)} ${n(d.toLowerCase())}', style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
            const SizedBox(width: 14),
          ],
        ]),
      ]),
    );
  }

  Widget _streaks(BuildContext context, Json dash) {
    final scheme = Theme.of(context).colorScheme;
    final s = Map<String, dynamic>.from((dash['streaks'] as Map?) ?? const {});
    Widget tile(String value, String label, IconData icon, Color color) => Expanded(
          child: Panel(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, size: 20, color: color),
              const SizedBox(height: 6),
              Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
              Text(label, style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
            ]),
          ),
        );
    return Row(children: [
      tile('${s['current'] ?? 0}', 'current streak', Icons.local_fire_department_rounded, difficultyColorOf(context, 'MEDIUM')),
      const SizedBox(width: 10),
      tile('${s['longest'] ?? 0}', 'longest streak', Icons.emoji_events_rounded, _tierColors['gold']!),
      const SizedBox(width: 10),
      tile('${s['activeDays'] ?? 0}', 'active days', Icons.calendar_month_rounded, scheme.primary),
    ]);
  }

  Widget _achievementsPanel(BuildContext context, Json data) {
    final scheme = Theme.of(context).colorScheme;
    final all = ((data['achievements'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    // Earned first (newest first), then the ones closest to done.
    double pct(Json a) {
      final p = (a['progress'] as Map?) ?? const {};
      final t = (p['target'] as num?) ?? 0;
      return t <= 0 ? 0 : ((p['current'] as num?) ?? 0) / t;
    }

    all.sort((a, b) {
      if (a['earned'] == true && b['earned'] == true) return '${b['earnedAt']}'.compareTo('${a['earnedAt']}');
      if (a['earned'] == true) return -1;
      if (b['earned'] == true) return 1;
      return pct(b).compareTo(pct(a));
    });
    final shown = _showAll ? all : all.take(6).toList();
    return Panel(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Expanded(child: Text('Achievements', style: TextStyle(fontWeight: FontWeight.w700))),
          Text('${data['earned']} of ${data['total']}', style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
        ]),
        const SizedBox(height: 6),
        for (final a in shown) _achievementRow(context, a, pct(a)),
        if (all.length > 6)
          TextButton(onPressed: () => setState(() => _showAll = !_showAll), child: Text(_showAll ? 'Show fewer' : 'Show all ${all.length}')),
      ]),
    );
  }

  Widget _achievementRow(BuildContext context, Json a, double pct) {
    final scheme = Theme.of(context).colorScheme;
    final earned = a['earned'] == true;
    final color = _tierColors[a['tier']] ?? scheme.primary;
    final p = (a['progress'] as Map?) ?? const {};
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        CircleAvatar(
          radius: 20,
          backgroundColor: earned ? color.withValues(alpha: 0.16) : scheme.surfaceContainerHighest,
          child: Icon(_achievementIcons[a['icon']] ?? Icons.star_rounded, size: 20, color: earned ? color : scheme.outline),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${a['name']}', style: TextStyle(fontWeight: FontWeight.w600, color: earned ? null : scheme.onSurfaceVariant)),
            Text('${a['description']}', style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
            if (!earned) ...[
              const SizedBox(height: 5),
              Row(children: [
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(value: pct.clamp(0.0, 1.0), minHeight: 4, color: color, backgroundColor: scheme.surfaceContainerHighest),
                  ),
                ),
                const SizedBox(width: 8),
                Text('${p['current'] ?? 0}/${p['target'] ?? 0}', style: TextStyle(fontSize: 11, color: scheme.outline)),
              ]),
            ],
          ]),
        ),
        if (earned) Icon(Icons.check_circle_rounded, size: 18, color: color),
      ]),
    );
  }
}
