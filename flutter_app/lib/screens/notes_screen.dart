import 'dart:async';

import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';
import 'note_screen.dart';

/// Search and read every problem you've written notes for.
class NotesScreen extends StatefulWidget {
  const NotesScreen({super.key});

  @override
  State<NotesScreen> createState() => _NotesScreenState();
}

class _NotesScreenState extends State<NotesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  List<Json>? _items;
  int _total = 0;
  bool _offline = false;
  String? _error;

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

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final q = _search.text.trim();
    try {
      final r = await AppScope.read(context).api.get('/problems', query: {
        'hasNotes': 'true',
        'pageSize': '50',
        'sort': 'updated',
        if (q.isNotEmpty) 'q': q,
      });
      if (!mounted || q != _search.text.trim()) return;
      final data = r.data as Map;
      setState(() {
        _items = ((data['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
        _total = (data['total'] as num?)?.toInt() ?? _items!.length;
        _offline = r.fromCache;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  void _onSearch(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), _load);
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    _reloadIfChanged(AppScope.of(context));
    final scheme = Theme.of(context).colorScheme;
    final items = _items;
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            ScreenTitle('Notes', subtitle: items == null ? null : '$_total problem${_total == 1 ? '' : 's'} with notes'),
            TextField(
              controller: _search,
              onChanged: _onSearch,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search title, tag or number',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () {
                          _search.clear();
                          _onSearch('');
                        },
                      ),
              ),
            ),
            const SizedBox(height: 12),
            if (_offline) const OfflineNote(),
            if (items == null && _error == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else if (items == null)
              MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your notes", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            else if (items.isEmpty)
              MessageView(
                icon: Icons.sticky_note_2_outlined,
                title: _search.text.isEmpty ? 'No notes yet' : 'No matches',
                body: _search.text.isEmpty ? 'Write notes on LeetCode with the extension, or on the website. They show up here.' : 'Try a different word or problem number.',
              )
            else
              for (final p in items) _row(context, p, scheme),
          ],
        ),
      ),
    );
  }

  Widget _row(BuildContext context, Json item, ColorScheme scheme) {
    final problem = Map<String, dynamic>.from((item['problem'] as Map?) ?? const {});
    final note = (item['note'] as Map?) ?? const {};
    final preview = [note['approach'], note['insights'], item['notes']]
        .whereType<String>()
        .map((s) => s.trim())
        .firstWhere((s) => s.isNotEmpty, orElse: () => '');
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Panel(
        padding: const EdgeInsets.all(14),
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => NoteScreen(id: item['id'] as String, initial: item))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(problemTitle(problem), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700))),
            if (item['favorite'] == true) Padding(padding: const EdgeInsets.only(left: 6), child: Icon(Icons.star_rounded, size: 16, color: difficultyColorOf(context, 'MEDIUM'))),
            const SizedBox(width: 8),
            DifficultyBadge(problem['difficulty'] as String?),
          ]),
          if (preview.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(preview.replaceAll(RegExp(r'[`*#>]'), '').replaceAll(RegExp(r'\s+'), ' '),
                maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
          ],
          const SizedBox(height: 6),
          Text('Updated ${relativeDay(item['updatedAt'] as String?)}', style: TextStyle(fontSize: 11.5, color: scheme.outline)),
        ]),
      ),
    );
  }
}
