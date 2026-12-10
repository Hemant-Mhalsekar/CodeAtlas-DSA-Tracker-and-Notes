import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

String _name(Map u) {
  final d = (u['displayName'] as String?)?.trim();
  return d == null || d.isEmpty ? '@${u['username']}' : d;
}

class _Avatar extends StatelessWidget {
  const _Avatar(this.user, {this.radius = 20});
  final Map user;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final url = user['avatarUrl'] as String?;
    final letter = _name(user).replaceAll('@', '').characters.firstOrNull?.toUpperCase() ?? '?';
    return CircleAvatar(
      radius: radius,
      backgroundColor: scheme.primaryContainer,
      foregroundImage: url == null || url.isEmpty ? null : NetworkImage(url),
      child: Text(letter, style: TextStyle(color: scheme.primary, fontWeight: FontWeight.w700)),
    );
  }
}

/// Friends, friend requests, the leaderboard and what friends solved lately.
class FriendsScreen extends StatelessWidget {
  const FriendsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Friends'),
          bottom: const TabBar(tabs: [Tab(text: 'Friends'), Tab(text: 'Leaderboard'), Tab(text: 'Activity')]),
        ),
        body: const SafeArea(top: false, child: TabBarView(children: [_FriendsTab(), _LeaderboardTab(), _ActivityTab()])),
      ),
    );
  }
}

/// Loads one GET endpoint with pull-to-refresh and error handling.
abstract class _Loader<T extends StatefulWidget> extends State<T> {
  Json? data;
  String? error;
  String get path;
  Map<String, String>? get query => null;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => load());
  }

  Future<void> load() async {
    try {
      final r = await AppScope.read(context).api.get(path, query: query);
      if (mounted) {
        setState(() {
          data = Map<String, dynamic>.from(r.data as Map);
          error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  Widget body(BuildContext context, Json data);

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error == null
          ? const Center(child: CircularProgressIndicator())
          : MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this", body: error, action: FilledButton(onPressed: load, child: const Text('Try again')));
    }
    return RefreshIndicator(onRefresh: load, child: body(context, d));
  }

  Future<void> act(Future<void> Function() action, [String? done]) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
      await load();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }
}

class _FriendsTab extends StatefulWidget {
  const _FriendsTab();

  @override
  State<_FriendsTab> createState() => _FriendsTabState();
}

class _FriendsTabState extends _Loader<_FriendsTab> {
  @override
  String get path => '/friends';

  Future<void> _add() async {
    final api = AppScope.read(context).api;
    final controller = TextEditingController();
    final username = await showDialog<String>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Add a friend'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'CodeAtlas username', prefixText: '@'),
          onSubmitted: (v) => Navigator.pop(c, v.trim()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, controller.text.trim()), child: const Text('Send request')),
        ],
      ),
    );
    if (username == null || username.isEmpty) return;
    await act(() async => api.post('/friends/requests', {'username': username.replaceAll('@', '')}), 'Request sent to @$username');
  }

  @override
  Widget body(BuildContext context, Json data) {
    final api = AppScope.read(context).api;
    final scheme = Theme.of(context).colorScheme;
    List<Json> list(String k) => ((data[k] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final friends = list('friends'), incoming = list('incoming'), outgoing = list('outgoing');
    return ListView(padding: const EdgeInsets.all(16), children: [
      FilledButton.tonalIcon(onPressed: _add, icon: const Icon(Icons.person_add_alt_rounded), label: const Text('Add a friend')),
      if (incoming.isNotEmpty) ...[
        const SizedBox(height: 18),
        const Text('Requests', style: TextStyle(fontWeight: FontWeight.w700)),
        for (final r in incoming)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: _Avatar(r['user'] as Map),
            title: Text(_name(r['user'] as Map)),
            subtitle: Text('@${(r['user'] as Map)['username']}'),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(tooltip: 'Decline', onPressed: () => act(() async => api.post('/friends/requests/${r['requestId']}/decline')), icon: const Icon(Icons.close_rounded)),
              IconButton.filled(tooltip: 'Accept', onPressed: () => act(() async => api.post('/friends/requests/${r['requestId']}/accept'), 'You\'re now friends'), icon: const Icon(Icons.check_rounded)),
            ]),
          ),
      ],
      const SizedBox(height: 18),
      Text('Friends (${friends.length})', style: const TextStyle(fontWeight: FontWeight.w700)),
      if (friends.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Text('Add friends by their CodeAtlas username to compare progress and start challenges.', style: TextStyle(color: scheme.onSurfaceVariant)),
        ),
      for (final f in friends)
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: _Avatar(f),
          title: Text(_name(f)),
          subtitle: Text(
            '${(f['summary'] as Map?)?['totalSolved'] ?? 0} solved · ${(f['summary'] as Map?)?['thisWeek'] ?? 0} this week · '
            '${(f['summary'] as Map?)?['currentStreak'] ?? 0}-day streak',
          ),
          trailing: PopupMenuButton<String>(
            onSelected: (_) => act(() async => api.delete('/friends/${f['friendshipId']}'), 'Removed'),
            itemBuilder: (_) => const [PopupMenuItem(value: 'remove', child: Text('Remove friend'))],
          ),
        ),
      if (outgoing.isNotEmpty) ...[
        const SizedBox(height: 18),
        Text('Waiting for them', style: TextStyle(fontWeight: FontWeight.w700, color: scheme.onSurfaceVariant)),
        for (final r in outgoing)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: _Avatar(r['user'] as Map),
            title: Text(_name(r['user'] as Map)),
            subtitle: Text('Sent ${relativeDay(r['sentAt'] as String?)}'),
            trailing: TextButton(onPressed: () => act(() async => api.delete('/friends/${r['requestId']}')), child: const Text('Cancel')),
          ),
      ],
    ]);
  }
}

class _LeaderboardTab extends StatefulWidget {
  const _LeaderboardTab();

  @override
  State<_LeaderboardTab> createState() => _LeaderboardTabState();
}

class _LeaderboardTabState extends _Loader<_LeaderboardTab> {
  String _scope = 'friends';
  String _period = 'week';

  @override
  String get path => '/leaderboard';
  @override
  Map<String, String>? get query => {'scope': _scope, 'period': _period};

  void _set(VoidCallback fn) {
    setState(() {
      fn();
      data = null;
    });
    load();
  }

  @override
  Widget body(BuildContext context, Json data) {
    final scheme = Theme.of(context).colorScheme;
    final rows = ((data['rows'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final me = data['me'] is Map ? Map<String, dynamic>.from(data['me'] as Map) : null;
    Widget row(Json r) {
      final isMe = r['isMe'] == true;
      final rank = (r['rank'] as num?)?.toInt() ?? 0;
      final medal = rank >= 1 && rank <= 3 ? const [Color(0xFFE0A21B), Color(0xFF8C94A6), Color(0xFFC07A3E)][rank - 1] : null;
      return Container(
        margin: const EdgeInsets.only(bottom: 6),
        decoration: BoxDecoration(color: isMe ? scheme.primaryContainer : null, borderRadius: BorderRadius.circular(14)),
        child: ListTile(
          leading: SizedBox(
            width: 64,
            child: Row(children: [
              SizedBox(
                width: 26,
                child: Text('$rank', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w800, color: medal ?? scheme.onSurfaceVariant)),
              ),
              const SizedBox(width: 6),
              _Avatar(r['user'] as Map, radius: 16),
            ]),
          ),
          title: Text(isMe ? 'You' : _name(r['user'] as Map), style: const TextStyle(fontWeight: FontWeight.w600)),
          subtitle: Text('${r['streak'] ?? 0}-day streak'),
          trailing: Text('${r['solved']}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        ),
      );
    }

    return ListView(padding: const EdgeInsets.all(16), children: [
      Row(children: [
        Expanded(
          child: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'friends', label: Text('Friends')), ButtonSegment(value: 'global', label: Text('Everyone'))],
            selected: {_scope},
            onSelectionChanged: (s) => _set(() => _scope = s.first),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'week', label: Text('Week')), ButtonSegment(value: 'all', label: Text('All time'))],
            selected: {_period},
            onSelectionChanged: (s) => _set(() => _period = s.first),
          ),
        ),
      ]),
      const SizedBox(height: 14),
      if (data['eligible'] == false)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text('To appear on the global board, verify your LeetCode account and make your profile public on the website.',
              style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
        ),
      if (rows.isEmpty) MessageView(icon: Icons.leaderboard_outlined, title: 'Nobody here yet', body: _scope == 'friends' ? 'Add friends to see how you compare.' : null),
      for (final r in rows) row(r),
      if (me != null) ...[const Divider(height: 24), row(me)],
    ]);
  }
}

class _ActivityTab extends StatefulWidget {
  const _ActivityTab();

  @override
  State<_ActivityTab> createState() => _ActivityTabState();
}

class _ActivityTabState extends _Loader<_ActivityTab> {
  @override
  String get path => '/friends/activity';

  @override
  Widget body(BuildContext context, Json data) {
    final scheme = Theme.of(context).colorScheme;
    final items = ((data['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    if (items.isEmpty) {
      return ListView(children: const [
        MessageView(icon: Icons.groups_outlined, title: 'Quiet for now', body: "What your friends solve in the last two weeks shows up here."),
      ]);
    }
    return ListView(padding: const EdgeInsets.all(16), children: [
      for (final it in items)
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: _Avatar(it['user'] as Map),
          title: Text(problemTitle(it), maxLines: 1, overflow: TextOverflow.ellipsis),
          subtitle: Text('${_name(it['user'] as Map)} · ${relativeDay(it['solvedAt'] as String?)}${it['youSolved'] == true ? ' · you solved it too' : ''}'),
          trailing: DifficultyBadge(it['difficulty'] as String?),
          onTap: it['url'] is String ? () => openLink(it['url'] as String) : null,
        ),
      if (items.isNotEmpty) Text('Last two weeks', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
    ]);
  }
}
