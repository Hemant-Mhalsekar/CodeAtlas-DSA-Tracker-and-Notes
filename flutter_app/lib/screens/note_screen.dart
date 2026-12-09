import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

/// One problem's full notes. Shows what the list already had, then loads the latest copy.
class NoteScreen extends StatefulWidget {
  const NoteScreen({super.key, required this.id, this.initial});
  final String id;
  final Json? initial;

  @override
  State<NoteScreen> createState() => _NoteScreenState();
}

class _NoteScreenState extends State<NoteScreen> {
  Json? _item;
  String? _error;

  @override
  void initState() {
    super.initState();
    _item = widget.initial;
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/problems/${widget.id}');
      if (mounted) setState(() => _item = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted && _item == null) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final item = _item;
    final problem = Map<String, dynamic>.from((item?['problem'] as Map?) ?? const {});
    final url = problem['url'] as String?;
    final patterns = ((item?['patterns'] as List?) ?? const []).cast<String>();
    return Scaffold(
      appBar: AppBar(
        title: Text(item == null ? 'Notes' : problemTitle(problem), overflow: TextOverflow.ellipsis),
        actions: [
          if (url != null) IconButton(onPressed: () => openLink(url), icon: const Icon(Icons.open_in_new_rounded), tooltip: 'Open on LeetCode'),
        ],
      ),
      body: item == null
          ? (_error != null
              ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this note", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
              : const Center(child: CircularProgressIndicator()))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
                Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  DifficultyBadge(problem['difficulty'] as String?),
                  if (item['status'] != null && item['status'] != 'SOLVED') Pill('Not solved yet', color: difficultyColorOf(context, 'MEDIUM')),
                  for (final p in patterns) Pill(p, color: scheme.primary),
                ]),
                const SizedBox(height: 6),
                Text(
                  [
                    if (item['reviewCount'] is num && (item['reviewCount'] as num) > 0) 'Revised ${item['reviewCount']}×',
                    if (item['updatedAt'] != null) 'updated ${relativeDay(item['updatedAt'] as String?)}',
                  ].join(' · '),
                  style: TextStyle(fontSize: 12, color: scheme.outline),
                ),
                const SizedBox(height: 16),
                NoteView(item),
                const SizedBox(height: 16),
                Text('To edit, open this problem on the website or on LeetCode with the extension.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: scheme.outline)),
              ]),
            ),
    );
  }
}
