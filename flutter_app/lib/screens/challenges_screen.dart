import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

List<Json> _maps(Object? list) => ((list as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

String _who(Map m) {
  if (m['me'] == true) return 'You';
  final d = (m['displayName'] as String?)?.trim();
  return d == null || d.isEmpty ? '@${m['username']}' : d;
}

String _ends(String? iso) {
  final end = iso == null ? null : DateTime.tryParse(iso)?.toLocal();
  if (end == null) return '';
  final left = end.difference(DateTime.now());
  if (left.isNegative) return 'Ended ${relativeDay(iso)}';
  if (left.inHours < 24) return 'Ends in ${left.inHours}h';
  return 'Ends in ${left.inDays} day${left.inDays == 1 ? '' : 's'}';
}

/// Challenges with friends: invites, the ones you're in and past results.
class ChallengesScreen extends StatefulWidget {
  const ChallengesScreen({super.key});

  @override
  State<ChallengesScreen> createState() => _ChallengesScreenState();
}

class _ChallengesScreenState extends State<ChallengesScreen> {
  Json? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/challenges');
      if (mounted) {
        setState(() {
          _data = Map<String, dynamic>.from(r.data as Map);
          _error = null;
        });
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _act(Future<void> Function() action, [String? done]) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
      await _load();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _create() async {
    final created = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const _NewChallengeScreen()));
    if (created == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final api = AppScope.read(context).api;
    return Scaffold(
      appBar: AppBar(title: const Text('Challenges')),
      floatingActionButton: FloatingActionButton.extended(onPressed: _create, icon: const Icon(Icons.flag_rounded), label: const Text('New challenge')),
      body: SafeArea(
        top: false,
        child: data == null
            ? (_error == null
                ? const Center(child: CircularProgressIndicator())
                : MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load challenges", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again'))))
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
                  for (final c in _maps(data['invites'])) ...[
                    _ChallengeCard(
                      c,
                      footer: Row(children: [
                        Expanded(child: OutlinedButton(onPressed: () => _act(() async => api.post('/challenges/${c['id']}/respond', {'accept': false})), child: const Text('Decline'))),
                        const SizedBox(width: 10),
                        Expanded(child: FilledButton(onPressed: () => _act(() async => api.post('/challenges/${c['id']}/respond', {'accept': true}), "You're in!"), child: const Text('Join'))),
                      ]),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (_maps(data['active']).isEmpty && _maps(data['invites']).isEmpty)
                    const MessageView(icon: Icons.flag_outlined, title: 'No challenges running', body: 'Start one with friends: first to solve the target wins.'),
                  for (final c in _maps(data['active'])) ...[
                    _ChallengeCard(
                      c,
                      footer: Align(
                        alignment: Alignment.centerRight,
                        child: c['isCreator'] == true
                            ? TextButton(onPressed: () => _confirm('Cancel this challenge for everyone?', () => api.delete('/challenges/${c['id']}')), child: const Text('Cancel challenge'))
                            : TextButton(onPressed: () => _confirm('Leave this challenge?', () => api.post('/challenges/${c['id']}/leave')), child: const Text('Leave')),
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (_maps(data['finished']).isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text('Finished', style: TextStyle(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    for (final c in _maps(data['finished'])) ...[_ChallengeCard(c), const SizedBox(height: 10)],
                  ],
                ]),
              ),
      ),
    );
  }

  Future<void> _confirm(String question, Future<dynamic> Function() action) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(question),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('No')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Yes')),
        ],
      ),
    );
    if (ok == true) await _act(() async => action());
  }
}

class _ChallengeCard extends StatelessWidget {
  const _ChallengeCard(this.c, {this.footer});
  final Json c;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final target = (c['target'] as num?)?.toInt() ?? 1;
    final members = _maps(c['members']);
    final status = c['status'] as String?;
    return Panel(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text('${c['title']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
          Pill(status == 'upcoming' ? 'Starts ${shortDate('${c['startsAt']}'.substring(0, 10))}' : _ends(c['endsAt'] as String?), color: scheme.primary),
        ]),
        if (c['myStatus'] == 'INVITED' && c['creator'] is Map)
          Padding(padding: const EdgeInsets.only(top: 4), child: Text('${_who(c['creator'] as Map)} invited you', style: TextStyle(color: scheme.onSurfaceVariant))),
        const SizedBox(height: 10),
        for (final m in members)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              SizedBox(width: 22, child: Text('${m['rank']}', style: TextStyle(fontWeight: FontWeight.w800, color: scheme.onSurfaceVariant))),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(_who(m), style: TextStyle(fontWeight: m['me'] == true ? FontWeight.w700 : FontWeight.w500))),
                    if (m['winner'] == true) const Icon(Icons.emoji_events_rounded, size: 16, color: Color(0xFFE0A21B)),
                    Text(' ${m['count']}/$target', style: const TextStyle(fontWeight: FontWeight.w700)),
                  ]),
                  const SizedBox(height: 4),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(99),
                    child: LinearProgressIndicator(
                      value: (((m['count'] as num?) ?? 0) / target).clamp(0.0, 1.0).toDouble(),
                      minHeight: 6,
                      backgroundColor: scheme.surfaceContainerHighest,
                      color: m['me'] == true ? scheme.primary : scheme.primary.withValues(alpha: 0.45),
                    ),
                  ),
                ]),
              ),
            ]),
          ),
        if (_maps(c['invited']).isNotEmpty)
          Text('Waiting on ${_maps(c['invited']).map(_who).join(', ')}', style: TextStyle(fontSize: 12, color: scheme.outline)),
        if (footer != null) ...[const SizedBox(height: 8), footer!],
      ]),
    );
  }
}

/// Start a challenge: solve N problems (any, or of one difficulty) within some days, with friends.
class _NewChallengeScreen extends StatefulWidget {
  const _NewChallengeScreen();

  @override
  State<_NewChallengeScreen> createState() => _NewChallengeScreenState();
}

class _NewChallengeScreenState extends State<_NewChallengeScreen> {
  String _kind = 'TOTAL';
  String _topic = 'arrays-hashing';
  int _target = 10;
  int _days = 7;
  final _title = TextEditingController();
  List<Json>? _friends;
  final Set<String> _invite = {};
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final r = await AppScope.read(context).api.get('/friends');
        if (mounted) setState(() => _friends = _maps((r.data as Map)['friends']));
      } on ApiException catch (e) {
        if (mounted) setState(() => _error = e.message);
      }
    });
  }

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  String _kindWord() => switch (_kind) {
        'TOTAL' => '',
        'TOPIC' => '${topicNames[_topic]} ',
        _ => '${difficultyLabel(_kind)} ',
      };

  Future<void> _submit() async {
    final api = AppScope.read(context).api;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await api.post('/challenges', {
        if (_title.text.trim().isNotEmpty) 'title': _title.text.trim(),
        'kind': _kind,
        if (_kind == 'TOPIC') 'topicId': _topic,
        'target': _target,
        'days': _days,
        'startsAt': DateTime.now().toUtc().toIso8601String(),
        'invite': _invite.toList(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    Widget stepper(String label, int value, int min, int max, ValueChanged<int> set) => Row(children: [
          Expanded(child: Text(label)),
          IconButton(onPressed: value > min ? () => setState(() => set(value - 1)) : null, icon: const Icon(Icons.remove_circle_outline_rounded)),
          SizedBox(width: 36, child: Text('$value', textAlign: TextAlign.center, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
          IconButton(onPressed: value < max ? () => setState(() => set(value + 1)) : null, icon: const Icon(Icons.add_circle_outline_rounded)),
        ]);
    return Scaffold(
      appBar: AppBar(title: const Text('New challenge')),
      body: SafeArea(
        top: false,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          const Text('Solve', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final (kind, label) in const [('TOTAL', 'Any problems'), ('EASY', 'Easy'), ('MEDIUM', 'Medium'), ('HARD', 'Hard'), ('TOPIC', 'One topic')])
              ChoiceChip(label: Text(label), selected: _kind == kind, onSelected: (_) => setState(() => _kind = kind)),
          ]),
          if (_kind == 'TOPIC') ...[
            const SizedBox(height: 12),
            DropdownMenu<String>(
              initialSelection: _topic,
              expandedInsets: EdgeInsets.zero,
              label: const Text('Topic'),
              dropdownMenuEntries: [for (final e in topicNames.entries) DropdownMenuEntry(value: e.key, label: e.value)],
              onSelected: (v) => setState(() => _topic = v ?? _topic),
            ),
          ],
          const SizedBox(height: 8),
          stepper('Problems', _target, 1, 200, (v) => _target = v),
          stepper('Days, starting today', _days, 1, 31, (v) => _days = v),
          const SizedBox(height: 8),
          TextField(controller: _title, decoration: const InputDecoration(labelText: 'Name (optional)', hintText: 'e.g. Mediums before Friday')),
          const SizedBox(height: 18),
          const Text('Invite friends', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          if (_friends == null && _error == null) const LinearProgressIndicator(),
          if (_friends != null && _friends!.isEmpty)
            Text('Add friends first (Friends → Add a friend). You can also run a challenge on your own.', style: TextStyle(color: scheme.onSurfaceVariant)),
          for (final f in _friends ?? const <Json>[])
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: _invite.contains(f['username']),
              onChanged: (v) => setState(() => v == true ? _invite.add(f['username'] as String) : _invite.remove(f['username'])),
              title: Text(_who(f)),
              subtitle: Text('@${f['username']}'),
            ),
          if (_error != null) ...[const SizedBox(height: 8), Text(_error!, style: TextStyle(color: scheme.error))],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _submit,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text('Start: $_target ${_kindWord()}problem${_target == 1 ? '' : 's'} in $_days day${_days == 1 ? '' : 's'}'),
          ),
        ]),
      ),
    );
  }
}
