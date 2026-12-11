import 'package:material_ui/material_ui.dart';

import '../announcement_banner.dart';
import '../api.dart';
import '../home_widget_sync.dart';
import '../reminders.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import '../widgets.dart';
import 'focus_screen.dart';
import 'quick_add.dart';
import 'session_screen.dart';
import 'shell.dart';

/// Today: what to do next, three numbers, the week and the day's plan.
class TodayScreen extends StatefulWidget {
  const TodayScreen({super.key});

  @override
  State<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends State<TodayScreen> {
  Json? _dash;
  Json? _daily;
  List<Json> _plan = [];
  bool _loaded = false;
  bool _offline = false;
  String? _error;
  late String _today = today();
  late String _day = _today;
  int _seenVersion = -1;

  /// Reloads when data changed elsewhere (a solve was logged, a note edited).
  void _reloadIfChanged(AppState app) {
    if (app.dataVersion == _seenVersion) return;
    _seenVersion = app.dataVersion;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  void _apply(Object? dash, Object? plan, Object? daily) {
    if (dash is Map) _dash = Map<String, dynamic>.from(dash);
    if (plan is Map && plan['items'] is List) _plan = (plan['items'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    if (daily is Map) _daily = daily['daily'] is Map ? Map<String, dynamic>.from(daily['daily'] as Map) : null;
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    _today = today();
    final planQuery = {'from': _today, 'to': addDays(_today, 6)};
    final dailyQuery = {'today': _today};
    // Show what's saved on the phone straight away, then refresh.
    if (!_loaded) {
      final dash = api.peek('/stats/dashboard');
      if (dash != null) {
        setState(() {
          _apply(dash, api.peek('/plan', query: planQuery), api.peek('/daily', query: dailyQuery));
          _loaded = true;
        });
      }
    }
    try {
      final results = await Future.wait([
        api.get('/stats/dashboard'),
        api.get('/plan', query: planQuery),
        api.get('/daily', query: dailyQuery).then<ApiResult<dynamic>?>((r) => r, onError: (_) => null),
      ]);
      if (!mounted) return;
      setState(() {
        _apply(results[0]!.data, results[1]!.data, results[2]?.data);
        _offline = results[0]!.fromCache;
        _error = null;
        _loaded = true;
      });
      _syncOutside();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = _loaded ? null : e.message);
    }
  }

  int get _dueCount => ((_dash?['revision'] as Map?)?['dueCount'] as num?)?.toInt() ?? 0;
  int get _streak => ((_dash?['streaks'] as Map?)?['current'] as num?)?.toInt() ?? 0;
  int get _solvedToday {
    final week = ((_dash?['week'] as List?) ?? const []).whereType<Map>();
    return (week.firstWhere((w) => w['date'] == _today, orElse: () => const {})['count'] as num?)?.toInt() ?? 0;
  }

  bool _isDone(Json p) => p['done'] == true || p['autoDone'] == true;

  /// Keeps the home-screen widget and the daily reminder's text in step with Today.
  void _syncOutside() {
    final todays = _plan.where((p) => p['date'] == _today).toList();
    final next = todays.where((p) => !_isDone(p)).map((p) => '${p['title']}').firstOrNull;
    updateHomeWidget(due: _dueCount, streak: _streak, planDone: todays.where(_isDone).length, planTotal: todays.length, next: next);
    Reminders.instance.updateDueCount(AppScope.read(context).prefs, _dueCount);
  }

  /// Ticks a task at once and saves in the background; undoes it if saving fails.
  Future<void> _toggle(Json item) async {
    if (item['autoDone'] == true) return;
    final api = AppScope.read(context).api;
    final was = item['done'] == true;
    setState(() => item['done'] = !was);
    try {
      await api.patch('/plan/${item['id']}', {'done': !was});
      _syncOutside();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => item['done'] = was);
      toast(context, e.message);
    }
  }

  Future<void> _itemMenu(Json item) async {
    final api = AppScope.read(context).api;
    final url = item['url'] as String?;
    final hard = context.c.hard;
    final action = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (url != null) ListTile(leading: const Icon(Icons.open_in_new_rounded), title: const Text('Open on LeetCode'), onTap: () => Navigator.pop(sheet, 'open')),
          ListTile(leading: const Icon(Icons.redo_rounded), title: const Text('Move to tomorrow'), onTap: () => Navigator.pop(sheet, 'tomorrow')),
          ListTile(leading: Icon(Icons.delete_outline_rounded, color: hard), title: Text('Remove', style: TextStyle(color: hard)), onTap: () => Navigator.pop(sheet, 'remove')),
        ]),
      ),
    );
    if (action == null || !mounted) return;
    if (action == 'open') {
      await openLink(url!);
      return;
    }
    try {
      if (action == 'tomorrow') await api.patch('/plan/${item['id']}', {'date': addDays(item['date'] as String, 1)});
      if (action == 'remove') await api.delete('/plan/${item['id']}');
      await _load();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    _reloadIfChanged(app);
    final c = context.c;
    final interview = app.user?['interview'] as Map?;
    final interviewIn = interview?['date'] is String ? daysBetween(_today, interview!['date'] as String) : null;

    final children = <Widget>[
      ScreenTitle('Hi, ${app.firstName}', subtitle: longDate(DateTime.now()), trailing: const AvatarButton()),
      if (app.update != null) _updateBanner(context, app),
      const AnnouncementBanner(),
      if (_offline) OfflineNote(pending: app.api.pendingReviews),
    ];

    if (!_loaded && _error == null) {
      children.addAll(const [Skeleton(height: 170, radius: 22), SizedBox(height: 16), Skeleton(height: 76), SizedBox(height: 16), SkeletonList(count: 4, height: 54)]);
    } else if (!_loaded) {
      children.add(MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load today", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load)));
    } else {
      var i = 0;
      children.addAll([
        Appear(index: i++, child: _hero(context)),
        const SizedBox(height: 16),
        Appear(index: i++, child: _stats(context)),
        if (interviewIn != null && interviewIn >= 0) ...[
          const SizedBox(height: 12),
          Appear(
            index: i++,
            child: Surface(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(children: [
                Icon(Icons.flag_outlined, size: 18, color: c.accent),
                const SizedBox(width: 10),
                Expanded(child: Text('${interview!['title'] ?? 'Interview'}', style: const TextStyle(fontWeight: FontWeight.w600))),
                Text(interviewIn == 0 ? 'Today' : '$interviewIn day${interviewIn == 1 ? '' : 's'}', style: TextStyle(fontWeight: FontWeight.w700, color: c.accent)),
              ]),
            ),
          ),
        ],
        const SizedBox(height: 18),
        Appear(index: i++, child: _week(context)),
        const SizedBox(height: 20),
        Appear(index: i++, child: _planList(context)),
        if (_daily != null) ...[const SizedBox(height: 18), Appear(index: i++, child: _dailyRow(context, _daily!))],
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

  Widget _updateBanner(BuildContext context, AppState app) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Surface(
        color: c.accentSoft,
        border: false,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        onTap: () => openLink(app.update!['downloadUrl'] as String),
        child: Row(children: [
          Icon(Icons.system_update_rounded, color: c.accent),
          const SizedBox(width: 12),
          Expanded(child: Text('Version ${app.update!['version']} is ready. Tap to download.', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: c.accentInk))),
        ]),
      ),
    );
  }

  /// The one thing to do next: the first open task, else the revision queue, else the daily.
  Widget _hero(BuildContext context) {
    final c = context.c;
    final todays = _plan.where((p) => p['date'] == _today).toList();
    final next = todays.where((p) => !_isDone(p)).firstOrNull;
    final done = todays.where(_isDone).length;
    var label = 'Next up';
    String title;
    String sub;
    String action;
    VoidCallback onAction;
    if (next != null) {
      title = '${next['title']}';
      sub = [next['topic'], difficultyLabel(next['difficulty'] as String?)].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
      final url = next['url'] as String?;
      action = url != null ? 'Open on LeetCode' : 'Mark as done';
      onAction = url != null ? () => openLink(url) : () => _toggle(next);
    } else if (_dueCount > 0) {
      title = 'Revise $_dueCount problem${_dueCount == 1 ? '' : 's'}';
      sub = 'About ${(_dueCount * 1.2).ceil()} min of flashcards';
      action = 'Start revising';
      onAction = () => push(context, const SessionScreen(deckId: 'due', deckName: 'Due now'));
    } else if (_daily != null && _daily!['solvedToday'] != true) {
      label = 'LeetCode daily';
      title = problemTitle(_daily!);
      sub = difficultyLabel(_daily!['difficulty'] as String?);
      action = 'Open on LeetCode';
      onAction = () => openLink(_daily!['url'] as String);
    } else {
      label = 'All clear';
      title = todays.isEmpty ? 'Nothing planned today' : "Today's plan is done";
      sub = 'Add a task or log something you solved.';
      action = 'Add to plan';
      onAction = () => showAddTask(context);
    }
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(22)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(label.toUpperCase(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: c.heroMuted))),
          if (todays.isNotEmpty) Text('$done of ${todays.length} done', style: TextStyle(fontSize: 12, color: c.heroMuted)),
        ]),
        const SizedBox(height: 12),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 250),
          child: Column(
            key: ValueKey(title),
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -0.3, color: c.onHero)),
              if (sub.isNotEmpty) ...[const SizedBox(height: 4), Text(sub, style: TextStyle(fontSize: 13, color: c.heroMuted))],
            ],
          ),
        ),
        const SizedBox(height: 16),
        Row(children: [
          Expanded(
            child: Pressable(
              onTap: onAction,
              child: Container(
                height: 46,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: c.onHero, borderRadius: BorderRadius.circular(12)),
                child: Text(action, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14, color: Color(0xFF17171A))),
              ),
            ),
          ),
          const SizedBox(width: 10),
          Tooltip(
            message: 'Focus timer',
            child: Pressable(
              onTap: () => push(context, const FocusScreen()),
              child: Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(color: c.heroButton, borderRadius: BorderRadius.circular(12)),
                child: Icon(Icons.timer_outlined, color: c.onHero, size: 21),
              ),
            ),
          ),
        ]),
      ]),
    );
  }

  Widget _stats(BuildContext context) {
    final c = context.c;
    Widget tile(int value, String label, {Color? color, VoidCallback? onTap}) => Expanded(
          child: Surface(
            onTap: onTap,
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CountUp(value, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.5, color: color ?? c.ink)),
              Text(label, style: TextStyle(fontSize: 12, color: c.muted)),
            ]),
          ),
        );
    return Row(children: [
      tile(_dueCount, 'to revise', color: c.accent, onTap: () => ShellScope.maybeOf(context)?.goTo(1)),
      const SizedBox(width: 10),
      tile(_streak, 'day streak'),
      const SizedBox(width: 10),
      tile(_solvedToday, 'solved today'),
    ]);
  }

  Widget _week(BuildContext context) {
    final c = context.c;
    return SizedBox(
      height: 66,
      child: Row(children: [
        for (var i = 0; i < 7; i++) ...[
          if (i > 0) const SizedBox(width: 6),
          Expanded(child: _dayChip(c, addDays(_today, i), i == 0)),
        ],
      ]),
    );
  }

  Widget _dayChip(AppColors c, String d, bool isToday) {
    final items = _plan.where((p) => p['date'] == d).toList();
    final left = items.where((p) => !_isDone(p)).length;
    final selected = d == _day;
    final fg = selected ? c.bg : c.ink;
    return Pressable(
      haptic: true,
      onTap: () => setState(() => _day = d),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: selected ? c.ink : c.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: selected ? c.ink : c.line),
        ),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Text(isToday ? 'Today' : weekdayShort(d), style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w500, color: fg.withValues(alpha: 0.7))),
          Text('${parseDay(d).day}', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: fg)),
          const SizedBox(height: 3),
          Container(
            width: 5,
            height: 5,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: items.isEmpty ? Colors.transparent : left == 0 ? c.easy : (selected ? c.bg : c.accent),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _planList(BuildContext context) {
    final c = context.c;
    final items = _plan.where((p) => p['date'] == _day).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(2, 0, 2, 6),
        child: Row(children: [
          Expanded(child: Text(_day == _today ? "Today's plan" : longDate(parseDay(_day)), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
          Pressable(
            onTap: () => showAddTask(context, day: _day),
            child: Padding(padding: const EdgeInsets.all(6), child: Text('Add', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: c.accent))),
          ),
        ]),
      ),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 220),
        child: Column(
          key: ValueKey(_day),
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: items.isEmpty
              ? [
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 18),
                    child: Text('Nothing planned. Tap Add, or plan problems on the website.', style: TextStyle(color: c.muted)),
                  ),
                ]
              : [for (final p in items) _planRow(context, p)],
        ),
      ),
    ]);
  }

  Widget _planRow(BuildContext context, Json item) {
    final c = context.c;
    final done = _isDone(item);
    final sub = [item['topic'], item['note'], if (item['autoDone'] == true) 'Done: you solved it'].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
    final url = item['url'] as String?;
    return Pressable(
      scale: 0.99,
      onTap: url != null ? () => openLink(url) : () => _toggle(item),
      onLongPress: () => _itemMenu(item),
      child: Container(
        padding: const EdgeInsets.fromLTRB(2, 9, 0, 9),
        decoration: BoxDecoration(border: Border(top: BorderSide(color: c.line))),
        child: Row(children: [
          CheckBubble(checked: done, onTap: item['autoDone'] == true ? null : () => _toggle(item), size: 22),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              AnimatedDefaultTextStyle(
                duration: const Duration(milliseconds: 200),
                style: TextStyle(
                  fontFamily: 'Inter',
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: done ? c.faint : c.ink,
                  decoration: done ? TextDecoration.lineThrough : TextDecoration.none,
                  decorationColor: c.faint,
                ),
                child: Text('${item['title']}', maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
              if (sub.isNotEmpty) ...[const SizedBox(height: 2), Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: c.muted))],
            ]),
          ),
          if (item['difficulty'] is String) ...[const SizedBox(width: 8), DiffDot(item['difficulty'] as String)],
          IconButton(
            tooltip: 'More',
            visualDensity: VisualDensity.compact,
            onPressed: () => _itemMenu(item),
            icon: Icon(Icons.more_horiz_rounded, color: c.faint),
          ),
        ]),
      ),
    );
  }

  Widget _dailyRow(BuildContext context, Json q) {
    final c = context.c;
    final api = AppScope.read(context).api;
    final solved = q['solvedToday'] == true;
    final planned = q['planned'] == true;
    return Surface(
      onTap: () => openLink(q['url'] as String),
      padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
      child: Row(children: [
        Icon(Icons.auto_awesome_outlined, color: c.accent, size: 20),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('LEETCODE DAILY', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: c.muted)),
            const SizedBox(height: 2),
            Text(problemTitle(q), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
          ]),
        ),
        const SizedBox(width: 8),
        if (solved)
          Text('Solved', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: c.easy))
        else if (planned)
          Text('Planned', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: c.muted))
        else
          AppButton(
            label: 'Plan',
            kind: ButtonKind.secondary,
            height: 36,
            expand: false,
            onTap: () async {
              try {
                await api.post('/daily/plan', {'today': _today});
                await _load();
              } on ApiException catch (e) {
                if (context.mounted) toast(context, e.message);
              }
            },
          ),
      ]),
    );
  }
}
