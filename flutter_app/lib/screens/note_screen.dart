import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../voice_notes.dart';
import '../widgets.dart';
import 'edit_note_screen.dart';

/// One problem's full notes. Shows what the list already had, then loads the latest copy.
class NoteScreen extends StatefulWidget {
  const NoteScreen({super.key, required this.id, this.initial, this.startEditing = false});
  final String id;
  final Json? initial;

  /// Open the editor straight away (after logging a new solve).
  final bool startEditing;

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
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _load();
      if (widget.startEditing && _item != null) _edit();
    });
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/problems/${widget.id}');
      if (mounted) setState(() => _item = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted && _item == null) setState(() => _error = e.message);
    }
  }

  Future<void> _edit() async {
    final item = _item;
    if (item == null) return;
    final saved = await Navigator.of(context).push<Json>(MaterialPageRoute(builder: (_) => EditNoteScreen(item: item)));
    if (saved != null && mounted) setState(() => _item = saved);
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final item = _item;
    final problem = Map<String, dynamic>.from((item?['problem'] as Map?) ?? const {});
    final url = problem['url'] as String?;
    final patterns = ((item?['patterns'] as List?) ?? const []).cast<String>();
    final hasNote = item != null && (((item['notes'] as String?)?.trim().isNotEmpty ?? false) || ((item['note'] as Map?)?.isNotEmpty ?? false));
    return Scaffold(
      appBar: AppBar(
        title: Text(item == null ? 'Notes' : problemTitle(problem), overflow: TextOverflow.ellipsis),
        actions: [
          if (item != null && hasNote) IconButton(onPressed: () => shareNote(item), icon: const Icon(Icons.share_rounded), tooltip: 'Share'),
          if (url != null) IconButton(onPressed: () => openLink(url), icon: const Icon(Icons.open_in_new_rounded), tooltip: 'Open on LeetCode'),
        ],
      ),
      floatingActionButton: item == null
          ? null
          : FloatingActionButton.extended(onPressed: _edit, icon: const Icon(Icons.edit_rounded), label: Text(hasNote ? 'Edit' : 'Add notes')),
      body: item == null
          ? (_error != null
              ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this note", body: _error, action: FilledButton(onPressed: _load, child: const Text('Try again')))
              : const Center(child: CircularProgressIndicator()))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: EdgeInsets.fromLTRB(16, 8, 16, 96 + MediaQuery.of(context).padding.bottom), children: [
                Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  DifficultyBadge(problem['difficulty'] as String?),
                  if (item['status'] != null && item['status'] != 'SOLVED') Pill(statusLabels[item['status']] ?? '', color: difficultyColorOf(context, 'MEDIUM')),
                  if (item['favorite'] == true) Icon(Icons.star_rounded, size: 18, color: difficultyColorOf(context, 'MEDIUM')),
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
                if (hasNote)
                  NoteView(item)
                else
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 32),
                    child: Text('No notes yet. Tap Add notes to write the approach, complexity and what tripped you up.',
                        textAlign: TextAlign.center, style: TextStyle(color: scheme.onSurfaceVariant)),
                  ),
                const SizedBox(height: 20),
                Panel(child: VoiceNotes(problemId: widget.id)),
              ]),
            ),
    );
  }
}
