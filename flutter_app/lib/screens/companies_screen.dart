import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

List<Json> _maps(Object? list) => ((list as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

/// Company prep: problems reported at each company, with your progress.
class CompaniesScreen extends StatefulWidget {
  const CompaniesScreen({super.key});

  @override
  State<CompaniesScreen> createState() => _CompaniesScreenState();
}

class _CompaniesScreenState extends State<CompaniesScreen> {
  List<Json>? _companies;
  String? _error;
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/companies');
      if (mounted) setState(() => _companies = _maps((r.data as Map)['companies']));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final q = _search.text.trim().toLowerCase();
    final shown = (_companies ?? const <Json>[]).where((c) => q.isEmpty || '${c['name']}'.toLowerCase().contains(q)).toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Company prep')),
      body: SafeArea(
        top: false,
        child: _companies == null
            ? (_error == null
                ? const Center(child: CircularProgressIndicator())
                : MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load companies", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again'))))
            : ListView(padding: const EdgeInsets.all(16), children: [
                TextField(
                  controller: _search,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(hintText: 'Search companies', prefixIcon: Icon(Icons.search_rounded)),
                ),
                const SizedBox(height: 12),
                for (final c in shown)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Panel(
                      padding: const EdgeInsets.all(14),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => _CompanyScreen(id: c['id'] as String, name: c['name'] as String))),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text('${c['name']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                          Text('${c['solved']}/${c['total']}', style: TextStyle(fontWeight: FontWeight.w700, color: scheme.primary)),
                        ]),
                        const SizedBox(height: 6),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(99),
                          child: LinearProgressIndicator(
                            value: ((c['total'] as num?) ?? 0) == 0 ? 0.0 : ((c['solved'] as num) / (c['total'] as num)).toDouble(),
                            minHeight: 5,
                            backgroundColor: scheme.surfaceContainerHighest,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text('Top: ${((c['top'] as List?) ?? const []).join(', ')}',
                            maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
                      ]),
                    ),
                  ),
                if (shown.isEmpty) const MessageView(icon: Icons.business_outlined, title: 'No company by that name'),
              ]),
      ),
    );
  }
}

class _CompanyScreen extends StatefulWidget {
  const _CompanyScreen({required this.id, required this.name});
  final String id;
  final String name;

  @override
  State<_CompanyScreen> createState() => _CompanyScreenState();
}

class _CompanyScreenState extends State<_CompanyScreen> {
  Json? _data;
  String? _error;
  String _filter = 'ALL';
  bool _hideSolved = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/companies/${widget.id}', query: {'today': today()});
      if (mounted) setState(() => _data = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _plan() async {
    final app = AppScope.read(context);
    final messenger = ScaffoldMessenger.of(context);
    var perDay = 2;
    var days = 7;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: Text('Plan ${widget.name} problems'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              const Expanded(child: Text('Per day')),
              IconButton(onPressed: perDay > 1 ? () => set(() => perDay--) : null, icon: const Icon(Icons.remove_rounded)),
              Text('$perDay', style: const TextStyle(fontWeight: FontWeight.w800)),
              IconButton(onPressed: perDay < 5 ? () => set(() => perDay++) : null, icon: const Icon(Icons.add_rounded)),
            ]),
            Row(children: [
              const Expanded(child: Text('For days')),
              IconButton(onPressed: days > 1 ? () => set(() => days--) : null, icon: const Icon(Icons.remove_rounded)),
              Text('$days', style: const TextStyle(fontWeight: FontWeight.w800)),
              IconButton(onPressed: days < 60 ? () => set(() => days++) : null, icon: const Icon(Icons.add_rounded)),
            ]),
            const SizedBox(height: 6),
            const Text('Most-asked unsolved problems go first, starting today.', style: TextStyle(fontSize: 12)),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add to plan')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    try {
      final r = await app.api.post('/companies/${widget.id}/plan', {
        'start': today(),
        'days': days,
        'perDay': perDay,
        if (_filter != 'ALL') 'difficulty': _filter,
      }) as Map;
      app.dataChanged();
      messenger.showSnackBar(SnackBar(content: Text('Added ${r['added']} problem${r['added'] == 1 ? '' : 's'} to your plan.')));
      _load();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final data = _data;
    final problems = _maps(data?['problems'])
        .where((p) => (_filter == 'ALL' || p['difficulty'] == _filter) && !(_hideSolved && p['solved'] == true))
        .toList();
    return Scaffold(
      appBar: AppBar(title: Text(widget.name)),
      floatingActionButton: data == null ? null : FloatingActionButton.extended(onPressed: _plan, icon: const Icon(Icons.event_note_rounded), label: const Text('Plan these')),
      body: SafeArea(
        top: false,
        child: data == null
            ? (_error == null
                ? const Center(child: CircularProgressIndicator())
                : MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load ${widget.name}", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again'))))
            : ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
                Text('${data['solved']} of ${data['total']} solved', style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                SegmentedButton<String>(
                  showSelectedIcon: false,
                  segments: [for (final d in ['ALL', 'EASY', 'MEDIUM', 'HARD']) ButtonSegment(value: d, label: Text(d == 'ALL' ? 'All' : difficultyLabel(d)))],
                  selected: {_filter},
                  onSelectionChanged: (s) => setState(() => _filter = s.first),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _hideSolved,
                  onChanged: (v) => setState(() => _hideSolved = v),
                  title: const Text('Hide solved'),
                ),
                for (final p in problems)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      p['solved'] == true ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                      color: p['solved'] == true ? difficultyColorOf(context, 'EASY') : scheme.outline,
                    ),
                    title: Text(problemTitle(p), maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text([
                      'Asked ${p['frequency']}×',
                      if (p['nc150'] == true) 'NeetCode 150',
                      if (p['plannedFor'] is String) 'planned ${shortDate(p['plannedFor'] as String)}',
                    ].join(' · ')),
                    trailing: DifficultyBadge(p['difficulty'] as String?),
                    onTap: () => openLink(p['url'] as String),
                  ),
                const SizedBox(height: 12),
                Text('From a community list of interview reports (2022).', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
              ]),
      ),
    );
  }
}
