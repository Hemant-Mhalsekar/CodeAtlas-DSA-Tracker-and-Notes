import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../home_widget_sync.dart';
import '../reminders.dart';
import '../widgets.dart';
import 'focus_screen.dart';
import 'settings_screen.dart';

/// Today: countdown, quick stats, the LeetCode daily and the plan for the next seven days.
class TodayScreen extends StatefulWidget {
  const TodayScreen({super.key, required this.onRevise});
  final VoidCallback onRevise;

  @override
  State<TodayScreen> createState() => _TodayScreenState();
}

class _TodayScreenState extends State<TodayScreen> {
  Json? _dash;
  Json? _daily;
  List<Json> _plan = [];
  bool _loading = true;
  bool _offline = false;
  String? _error;
  late String _today;
  late String _day;
  final _newTask = TextEditingController();
  bool _adding = false;

  @override
  void initState() {
    super.initState();
    _today = today();
    _day = _today;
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

  @override
  void dispose() {
    _newTask.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    _today = today();
    final to = addDays(_today, 6);
    try {
      final results = await Future.wait([
        api.get('/stats/dashboard'),
        api.get('/plan', query: {'from': _today, 'to': to}),
        api.get('/daily', query: {'today': _today}).then<ApiResult<dynamic>?>((r) => r, onError: (_) => null),
      ]);
      if (!mounted) return;
      setState(() {
        _dash = Map<String, dynamic>.from(results[0]!.data as Map);
        _plan = ((results[1]!.data as Map)['items'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        final daily = results[2]?.data;
        _daily = daily is Map && daily['daily'] is Map ? Map<String, dynamic>.from(daily['daily'] as Map) : null;
        _offline = results[0]!.fromCache || results[1]!.fromCache;
        _error = null;
        _loading = false;
      });
      _syncOutside();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  /// Keeps the home-screen widget and the daily reminder's text in step with Today.
  void _syncOutside() {
    final todays = _plan.where((p) => p['date'] == _today).toList();
    final done = todays.where((p) => p['done'] == true || p['autoDone'] == true).length;
    final next = todays.where((p) => p['done'] != true && p['autoDone'] != true).map((p) => '${p['title']}').firstOrNull;
    final streak = ((_dash?['streaks'] as Map?)?['current'] as num?)?.toInt() ?? 0;
    updateHomeWidget(due: _dueCount, streak: streak, planDone: done, planTotal: todays.length, next: next);
    Reminders.instance.updateDueCount(AppScope.read(context).prefs, _dueCount);
  }

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _addTask() async {
    final title = _newTask.text.trim();
    if (title.isEmpty) return;
    final api = AppScope.read(context).api;
    setState(() => _adding = true);
    await _run(() async {
      await api.post('/plan', {'date': _day, 'kind': 'CUSTOM', 'title': title});
      _newTask.clear();
    });
    if (mounted) setState(() => _adding = false);
  }

  @override
  Widget build(BuildContext context) {
    _reloadIfChanged(AppScope.of(context));
    final app = AppScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final interview = app.user?['interview'] as Map?;
    final interviewIn = interview?['date'] is String ? daysBetween(_today, interview!['date'] as String) : null;

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            ScreenTitle(
              '${greeting()}, ${app.firstName}',
              subtitle: longDate(DateTime.now()),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                IconButton.filledTonal(
                  tooltip: 'Focus timer',
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FocusScreen())),
                  icon: const Icon(Icons.timer_outlined),
                ),
                IconButton(
                  tooltip: 'Settings',
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SettingsScreen())),
                  icon: Badge(isLabelVisible: app.update != null, smallSize: 8, child: const Icon(Icons.settings_outlined)),
                ),
              ]),
            ),
            if (_offline) OfflineNote(pending: app.api.pendingReviews),
            if (app.update != null) ...[
              Panel(
                color: scheme.primaryContainer,
                padding: const EdgeInsets.fromLTRB(16, 10, 8, 10),
                onTap: () => openLink(app.update!['downloadUrl'] as String),
                child: Row(children: [
                  Icon(Icons.system_update_rounded, color: scheme.primary),
                  const SizedBox(width: 12),
                  Expanded(child: Text('Version ${app.update!['version']} is out. Tap to download; it installs over this one.', style: const TextStyle(fontSize: 13))),
                  Icon(Icons.chevron_right_rounded, color: scheme.primary),
                ]),
              ),
              const SizedBox(height: 12),
            ],
            if (_loading)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else if (_error != null)
              MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load today", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            else ...[
              if (interviewIn != null && interviewIn >= 0) ...[
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: BoxDecoration(gradient: const LinearGradient(colors: [brand, brandLight]), borderRadius: BorderRadius.circular(18)),
                  child: Row(children: [
                    Expanded(child: Text('${interview!['title'] ?? 'Interview'}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600))),
                    Text(interviewIn == 0 ? 'Today!' : '$interviewIn day${interviewIn == 1 ? '' : 's'}', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800)),
                  ]),
                ),
                const SizedBox(height: 12),
              ],
              _stats(context),
              const SizedBox(height: 12),
              if (_daily != null) ...[_dailyCard(context, _daily!), const SizedBox(height: 12)],
              _weekStrip(context),
              const SizedBox(height: 12),
              _dayPlan(context),
              if (_dueCount > 0 && _day == _today) ...[
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed: widget.onRevise,
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                  icon: const Icon(Icons.layers_rounded),
                  label: Text('Revise $_dueCount due problem${_dueCount == 1 ? '' : 's'}'),
                ),
              ],
            ],
            if (!_loading && _error == null) const SizedBox(height: 8),
            if (!_loading && _error == null)
              Text('Pull down to refresh', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
          ],
        ),
      ),
    );
  }

  int get _dueCount => ((_dash?['revision'] as Map?)?['dueCount'] as num?)?.toInt() ?? 0;

  Widget _stats(BuildContext context) {
    final week = ((_dash?['week'] as List?) ?? const []).cast<Map>();
    final solvedToday = (week.firstWhere((w) => w['date'] == _today, orElse: () => const {})['count'] as num?)?.toInt() ?? 0;
    final streak = ((_dash?['streaks'] as Map?)?['current'] as num?)?.toInt() ?? 0;
    final scheme = Theme.of(context).colorScheme;
    Widget tile(String value, String label, {IconData? icon, Color? color, VoidCallback? onTap}) => Expanded(
          child: Panel(
            onTap: onTap,
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text(value, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: color)),
                if (icon != null) ...[const SizedBox(width: 4), Icon(icon, size: 18, color: color ?? scheme.primary)],
              ]),
              Text(label, style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
            ]),
          ),
        );
    return Row(children: [
      tile('$solvedToday', 'solved today'),
      const SizedBox(width: 10),
      tile('$streak', 'day streak', icon: Icons.local_fire_department_rounded, color: difficultyColor('MEDIUM', Theme.of(context).brightness)),
      const SizedBox(width: 10),
      tile('$_dueCount', 'to revise →', icon: Icons.layers_rounded, color: scheme.primary, onTap: widget.onRevise),
    ]);
  }

  Widget _dailyCard(BuildContext context, Json q) {
    final scheme = Theme.of(context).colorScheme;
    final api = AppScope.read(context).api;
    final solved = q['solvedToday'] == true;
    final planned = q['planned'] == true;
    return Panel(
      onTap: () => openLink(q['url'] as String),
      child: Row(children: [
        CircleAvatar(backgroundColor: scheme.primaryContainer, child: Icon(Icons.auto_awesome_rounded, color: scheme.primary)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('LEETCODE DAILY', style: TextStyle(fontSize: 11, letterSpacing: 0.8, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant)),
            Text(problemTitle(q), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Row(children: [
              DifficultyBadge(q['difficulty'] as String?),
              if (solved) ...[const SizedBox(width: 8), Text('Solved today', style: TextStyle(fontSize: 12, color: difficultyColor('EASY', Theme.of(context).brightness)))],
            ]),
          ]),
        ),
        if (!solved)
          planned
              ? Text('Planned', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: difficultyColor('EASY', Theme.of(context).brightness)))
              : OutlinedButton.icon(
                  onPressed: () => _run(() async => api.post('/daily/plan', {'today': _today})),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('Add'),
                ),
      ]),
    );
  }

  Widget _weekStrip(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return SizedBox(
      height: 78,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: 7,
        separatorBuilder: (context, index) => const SizedBox(width: 8),
        itemBuilder: (context, i) {
          final d = addDays(_today, i);
          final items = _plan.where((p) => p['date'] == d).toList();
          final left = items.where((p) => p['done'] != true && p['autoDone'] != true).length;
          final selected = d == _day;
          return GestureDetector(
            onTap: () => setState(() => _day = d),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              width: 58,
              decoration: BoxDecoration(
                color: selected ? scheme.primary : (Theme.of(context).brightness == Brightness.dark ? const Color(0xFF18181E) : Colors.white),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: selected ? scheme.primary : scheme.outlineVariant),
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(i == 0 ? 'Today' : weekdayShort(d), style: TextStyle(fontSize: 11, color: selected ? scheme.onPrimary.withValues(alpha: 0.85) : scheme.onSurfaceVariant)),
                Text('${parseDay(d).day}', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: selected ? scheme.onPrimary : null)),
                const SizedBox(height: 3),
                Container(
                  width: 6,
                  height: 6,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: items.isEmpty ? Colors.transparent : left == 0 ? difficultyColor('EASY', Theme.of(context).brightness) : (selected ? scheme.onPrimary : scheme.primary),
                  ),
                ),
              ]),
            ),
          );
        },
      ),
    );
  }

  Widget _dayPlan(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final api = AppScope.read(context).api;
    final items = _plan.where((p) => p['date'] == _day).toList();
    final done = items.where((p) => p['done'] == true || p['autoDone'] == true).length;
    return Panel(
      padding: EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
          child: Row(children: [
            Expanded(child: Text(_day == _today ? "Today's plan" : shortDate(_day), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
            if (items.isNotEmpty) Text('$done/${items.length} done', style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
          ]),
        ),
        if (items.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(value: done / items.length, minHeight: 6, color: difficultyColor('EASY', Theme.of(context).brightness), backgroundColor: scheme.surfaceContainerHighest),
            ),
          ),
        if (items.isEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Text('Nothing planned. Add a task below, or plan problems on the website.', style: TextStyle(color: scheme.onSurfaceVariant)),
          ),
        for (final item in items) _planRow(context, item, api),
        const Divider(height: 1),
        Padding(
          padding: const EdgeInsets.all(10),
          child: Row(children: [
            Expanded(
              child: TextField(
                controller: _newTask,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _addTask(),
                decoration: const InputDecoration(hintText: 'Add a task', isDense: true, contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 12)),
              ),
            ),
            const SizedBox(width: 8),
            IconButton.filled(
              onPressed: _adding ? null : _addTask,
              icon: _adding ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.add_rounded),
              tooltip: 'Add task',
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _planRow(BuildContext context, Json item, ApiClient api) {
    final scheme = Theme.of(context).colorScheme;
    final auto = item['autoDone'] == true;
    final done = item['done'] == true || auto;
    final url = item['url'] as String?;
    final sub = [item['topic'], item['note']].whereType<String>().where((s) => s.isNotEmpty).join(' · ');
    return ListTile(
      contentPadding: const EdgeInsets.only(left: 6, right: 4),
      leading: Checkbox(
        value: done,
        onChanged: auto ? null : (v) => _run(() async => api.patch('/plan/${item['id']}', {'done': v == true})),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      ),
      title: Text(
        '${item['title']}',
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontWeight: FontWeight.w600, decoration: done ? TextDecoration.lineThrough : null, color: done ? scheme.outline : null),
      ),
      subtitle: sub.isEmpty ? (auto ? const Text('Done: you solved it') : null) : Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis),
      onTap: url == null ? null : () => openLink(url),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        if (item['difficulty'] is String) DifficultyBadge(item['difficulty'] as String),
        PopupMenuButton<String>(
          tooltip: 'More',
          onSelected: (v) {
            if (v == 'open' && url != null) openLink(url);
            if (v == 'tomorrow') _run(() async => api.patch('/plan/${item['id']}', {'date': addDays(item['date'] as String, 1)}));
            if (v == 'remove') _run(() async => api.delete('/plan/${item['id']}'));
          },
          itemBuilder: (_) => [
            if (url != null) const PopupMenuItem(value: 'open', child: Text('Open on LeetCode')),
            const PopupMenuItem(value: 'tomorrow', child: Text('Move to tomorrow')),
            const PopupMenuItem(value: 'remove', child: Text('Remove')),
          ],
        ),
      ]),
    );
  }
}
