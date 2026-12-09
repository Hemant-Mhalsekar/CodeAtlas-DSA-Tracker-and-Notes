import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';
import 'quiz_screen.dart';
import 'session_screen.dart';

/// Lists the flashcard decks: due, needs work, favourites, everything, then by pattern, company and mistake.
class ReviseScreen extends StatefulWidget {
  const ReviseScreen({super.key});

  @override
  State<ReviseScreen> createState() => _ReviseScreenState();
}

class _ReviseScreenState extends State<ReviseScreen> {
  Json? _data;
  bool _offline = false;
  String? _error;
  bool _saving = false;
  bool _saved = false;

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
    try {
      final r = await AppScope.read(context).api.get('/revision/decks');
      if (!mounted) return;
      setState(() {
        _data = Map<String, dynamic>.from(r.data as Map);
        _offline = r.fromCache;
        _error = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  /// Fetches the main decks once so they open later without internet.
  Future<void> _saveOffline() async {
    final api = AppScope.read(context).api;
    setState(() => _saving = true);
    try {
      for (final d in ['due', 'hard', 'favorites', 'all']) {
        await api.get('/revision/cards', query: {'deck': d});
      }
      if (mounted) setState(() => _saved = true);
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _open(Json deck) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => SessionScreen(deckId: deck['id'] as String, deckName: deck['name'] as String)));
    _load();
  }

  List<Json> _list(String key) => ((_data?[key] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  @override
  Widget build(BuildContext context) {
    _reloadIfChanged(AppScope.of(context));
    final scheme = Theme.of(context).colorScheme;
    final app = AppScope.of(context);
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          children: [
            const ScreenTitle('Revise', subtitle: 'Flashcards from your notes'),
            if (_offline) OfflineNote(pending: app.api.pendingReviews),
            if (_data == null && _error == null)
              const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))
            else if (_data == null)
              MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load your decks", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
            else if ((_data!['total'] as num? ?? 0) == 0)
              const MessageView(
                icon: Icons.layers_outlined,
                title: 'No problems yet',
                body: 'Solve problems on LeetCode with the CodeAtlas extension, or add them on the website. They turn into flashcards here.',
              )
            else ...[
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.55,
                children: [for (final d in _list('main')) _mainDeck(context, d)],
              ),
              const SizedBox(height: 6),
              Text('${_data!['withNotes']} of ${_data!['total']} problems have notes. Cards with notes come first.', style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
              const SizedBox(height: 18),
              const Text('Quiz yourself', style: TextStyle(fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              for (final mode in QuizMode.values)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Panel(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => QuizScreen(mode: mode))),
                    child: Row(children: [
                      Icon(mode.icon, color: scheme.primary),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(mode.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                          Text(mode.subtitle, style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
                        ]),
                      ),
                      Icon(Icons.chevron_right_rounded, color: scheme.outline),
                    ]),
                  ),
                ),
              _chips(context, 'By pattern', Icons.track_changes_rounded, _list('topics')),
              _chips(context, 'By company', Icons.business_rounded, _list('companies')),
              _chips(context, 'By mistake', Icons.warning_amber_rounded, _list('mistakes')),
              const SizedBox(height: 16),
              Panel(
                child: Row(children: [
                  Icon(_saved ? Icons.download_done_rounded : Icons.download_for_offline_outlined, color: scheme.primary),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      _saved ? 'Saved. Your main decks open without internet; ratings sync later.' : 'Save your main decks to this phone for the commute.',
                      style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant),
                    ),
                  ),
                  if (!_saved)
                    TextButton(
                      onPressed: _saving ? null : _saveOffline,
                      child: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Save'),
                    ),
                ]),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _mainDeck(BuildContext context, Json d) {
    final scheme = Theme.of(context).colorScheme;
    final count = (d['count'] as num?)?.toInt() ?? 0;
    final isDue = d['id'] == 'due';
    final (IconData icon, Color color) = switch (d['id']) {
      'due' => (Icons.schedule_rounded, scheme.primary),
      'hard' => (Icons.trending_up_rounded, difficultyColorOf(context, 'HARD')),
      'favorites' => (Icons.star_rounded, difficultyColorOf(context, 'MEDIUM')),
      _ => (Icons.layers_rounded, scheme.onSurfaceVariant),
    };
    return Panel(
      padding: const EdgeInsets.all(14),
      color: isDue && count > 0 ? scheme.primaryContainer : null,
      onTap: count == 0 ? null : () => _open(d),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Icon(icon, color: color),
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('$count', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          Text('${d['name']}', style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
        ]),
      ]),
    );
  }

  Widget _chips(BuildContext context, String title, IconData icon, List<Json> decks) {
    if (decks.isEmpty) return const SizedBox.shrink();
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(icon, size: 16, color: scheme.onSurfaceVariant),
          const SizedBox(width: 6),
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        ]),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final d in decks)
            ActionChip(
              label: Text('${d['name']}  ${d['count']}'),
              onPressed: () => _open(d),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99)),
            ),
        ]),
      ]),
    );
  }
}
