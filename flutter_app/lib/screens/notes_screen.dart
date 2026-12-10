import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import '../widgets.dart';
import 'note_screen.dart';
import 'shell.dart';

const _filters = [('all', 'All'), ('fav', 'Favourites'), ('EASY', 'Easy'), ('MEDIUM', 'Medium'), ('HARD', 'Hard')];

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
  String _filter = 'all';
  int _seenVersion = -1;
  int _request = 0;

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

  Map<String, String> get _query {
    final q = _search.text.trim();
    return {
      'hasNotes': 'true',
      'pageSize': '50',
      'sort': 'updated',
      if (q.isNotEmpty) 'q': q,
      if (_filter == 'fav') 'favorite': 'true',
      if (_filter.length > 3) 'difficulty': _filter,
    };
  }

  void _apply(Object? data) {
    if (data is! Map) return;
    _items = ((data['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    _total = (data['total'] as num?)?.toInt() ?? _items!.length;
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    final query = _query;
    final request = ++_request;
    final cached = api.peek('/problems', query: query);
    if (cached != null) setState(() => _apply(cached));
    try {
      final r = await api.get('/problems', query: query);
      if (!mounted || request != _request) return; // a newer search started meanwhile
      setState(() {
        _apply(r.data);
        _offline = r.fromCache;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted && request == _request && _items == null) setState(() => _error = e.message);
    }
  }

  void _onSearch(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), _load);
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    _reloadIfChanged(app);
    final c = context.c;
    final items = _items;
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: _load,
        child: CustomScrollView(slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            sliver: SliverList.list(children: [
              const ScreenTitle('Notes', trailing: AvatarButton()),
              TextField(
                controller: _search,
                onChanged: _onSearch,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: 'Search by title, number or pattern',
                  prefixIcon: Icon(Icons.search_rounded, color: c.faint),
                  suffixIcon: _search.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Clear',
                          icon: const Icon(Icons.close_rounded),
                          onPressed: () {
                            _search.clear();
                            _onSearch('');
                          },
                        ),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                height: 34,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: _filters.length,
                  separatorBuilder: (context, i) => const SizedBox(width: 8),
                  itemBuilder: (context, i) {
                    final (id, label) = _filters[i];
                    return ChoicePill(
                      label: label,
                      selected: _filter == id,
                      onTap: () {
                        setState(() => _filter = id);
                        _load();
                      },
                    );
                  },
                ),
              ),
              const SizedBox(height: 14),
              if (_offline) const OfflineNote(),
              if (items != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(2, 0, 2, 10),
                  child: Text('$_total problem${_total == 1 ? '' : 's'} with notes', style: TextStyle(fontSize: 13, color: c.muted)),
                ),
            ]),
          ),
          if (items == null && _error == null)
            const SliverPadding(padding: EdgeInsets.symmetric(horizontal: 20), sliver: SliverToBoxAdapter(child: SkeletonList(count: 5, height: 96)))
          else if (items == null)
            SliverToBoxAdapter(child: MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your notes", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load)))
          else if (items.isEmpty)
            SliverToBoxAdapter(
              child: MessageView(
                icon: Icons.description_outlined,
                title: _search.text.isEmpty && _filter == 'all' ? 'No notes yet' : 'No matches',
                body: _search.text.isEmpty && _filter == 'all'
                    ? 'Write notes on LeetCode with the extension, or open a problem and tap Edit.'
                    : 'Try a different word, number or filter.',
              ),
            )
          else
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 32),
              // Built lazily, so long lists scroll smoothly.
              sliver: SliverList.separated(
                itemCount: items.length,
                separatorBuilder: (context, i) => const SizedBox(height: 10),
                itemBuilder: (context, i) => Appear(index: i, child: _row(context, items[i])),
              ),
            ),
        ]),
      ),
    );
  }

  Widget _row(BuildContext context, Json item) {
    final c = context.c;
    final problem = Map<String, dynamic>.from((item['problem'] as Map?) ?? const {});
    final note = (item['note'] as Map?) ?? const {};
    final preview = [note['approach'], note['insights'], item['notes']].whereType<String>().map((s) => s.trim()).firstWhere((s) => s.isNotEmpty, orElse: () => '');
    final patterns = ((item['patterns'] as List?) ?? const []).whereType<String>();
    final meta = [if (patterns.isNotEmpty) patterns.first, 'edited ${relativeDay(item['updatedAt'] as String?)}'].join(' · ');
    return Surface(
      onTap: () => push(context, NoteScreen(id: item['id'] as String, initial: item)),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(problemTitle(problem), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600))),
          if (item['favorite'] == true) Padding(padding: const EdgeInsets.only(left: 6), child: Icon(Icons.star_rounded, size: 16, color: c.medium)),
          const SizedBox(width: 8),
          DiffDot(problem['difficulty'] as String?, label: false, size: 8),
        ]),
        if (preview.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(preview.replaceAll(RegExp(r'[`*#>]'), '').replaceAll(RegExp(r'\s+'), ' '),
              maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, height: 1.45, color: c.ink2)),
        ],
        const SizedBox(height: 6),
        Text(meta, style: TextStyle(fontSize: 12, color: c.muted)),
      ]),
    );
  }
}
