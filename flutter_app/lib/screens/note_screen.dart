import 'package:material_ui/material_ui.dart';

import '../ai_coach.dart';
import '../api.dart';
import '../dictate_notes.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import '../voice_notes.dart';
import '../widgets.dart';
import 'edit_note_screen.dart';

/// One problem's notes, with Notes / Code / Voice tabs. Shows what the list already had, then refreshes.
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
  String _tab = 'notes';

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
    final api = AppScope.read(context).api;
    if (_item == null) {
      final cached = api.peek('/problems/${widget.id}');
      if (cached is Map) setState(() => _item = Map<String, dynamic>.from(cached));
    }
    try {
      final r = await api.get('/problems/${widget.id}');
      if (mounted) setState(() => _item = Map<String, dynamic>.from(r.data as Map));
    } on ApiException catch (e) {
      if (mounted && _item == null) setState(() => _error = e.message);
    }
  }

  Future<void> _edit() async {
    final item = _item;
    if (item == null) return;
    final saved = await push<Json>(context, EditNoteScreen(item: item));
    if (saved != null && mounted) setState(() => _item = saved);
  }

  /// Stars or un-stars at once; undoes it if saving fails.
  Future<void> _toggleFavourite() async {
    final item = _item;
    if (item == null) return;
    final app = AppScope.read(context);
    final was = item['favorite'] == true;
    setState(() => item['favorite'] = !was);
    try {
      await app.api.patch('/problems/${widget.id}', {'favorite': !was});
      app.dataChanged();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => item['favorite'] = was);
      toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final item = _item;
    final problem = Map<String, dynamic>.from((item?['problem'] as Map?) ?? const {});
    final url = problem['url'] as String?;
    final note = (item?['note'] as Map?) ?? const {};
    final hasCode = note['code'] is String && (note['code'] as String).trim().isNotEmpty;
    final hasNote = item != null && (((item['notes'] as String?)?.trim().isNotEmpty ?? false) || note.isNotEmpty || ((item['mistakes'] as List?)?.isNotEmpty ?? false));
    final patterns = ((item?['patterns'] as List?) ?? const []).whereType<String>().toList();
    final fav = item?['favorite'] == true;

    return Scaffold(
      body: SafeArea(
        child: item == null
            ? Column(children: [
                const BackHeader(),
                Expanded(
                  child: _error != null
                      ? MessageView(icon: Icons.cloud_off_rounded, title: "Couldn't load this note", body: _error, action: AppButton(label: 'Try again', expand: false, height: 44, onTap: _load))
                      : const Padding(padding: EdgeInsets.all(20), child: SkeletonList(count: 4, height: 90)),
                ),
              ])
            : Column(children: [
                BackHeader(actions: [
                  CircleButton(
                    icon: fav ? Icons.star_rounded : Icons.star_outline_rounded,
                    color: fav ? c.medium : null,
                    tooltip: fav ? 'Remove from favourites' : 'Add to favourites',
                    onTap: _toggleFavourite,
                  ),
                  CircleButton(icon: Icons.auto_awesome_rounded, color: c.accent, tooltip: 'AI coach', onTap: () => showAiCoach(context, widget.id)),
                  if (hasNote) CircleButton(icon: Icons.ios_share_rounded, tooltip: 'Share', onTap: () => shareNote(item)),
                  if (url != null) CircleButton(icon: Icons.open_in_new_rounded, tooltip: 'Open on LeetCode', onTap: () => openLink(url)),
                  AppButton(label: hasNote ? 'Edit' : 'Add notes', expand: false, height: 40, onTap: _edit),
                ]),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: [
                      Text(problemTitle(problem), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: -0.5, height: 1.2)),
                      const SizedBox(height: 8),
                      Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        DiffDot(problem['difficulty'] as String?),
                        if (item['status'] != null && item['status'] != 'SOLVED')
                          Text(statusLabels[item['status']] ?? '', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: c.medium)),
                        for (final p in patterns) Text(p, style: TextStyle(fontSize: 12, color: c.muted)),
                        if (item['reviewCount'] is num && (item['reviewCount'] as num) > 0)
                          Text('revised ${item['reviewCount']}×', style: TextStyle(fontSize: 12, color: c.muted)),
                      ]),
                      const SizedBox(height: 18),
                      Segmented<String>(
                        options: const [('notes', 'Notes'), ('code', 'Code'), ('voice', 'Voice')],
                        value: _tab,
                        onChanged: (v) => setState(() => _tab = v),
                      ),
                      const SizedBox(height: 18),
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 220),
                        child: KeyedSubtree(
                          key: ValueKey(_tab),
                          child: switch (_tab) {
                            'code' => hasCode
                                ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                    if (note['codeLanguage'] is String) ...[
                                      Text('${note['codeLanguage']}'.toUpperCase(), style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: c.muted)),
                                      const SizedBox(height: 8),
                                    ],
                                    CodeBlock(note['code'] as String),
                                  ])
                                : _empty(context, 'No code saved', 'Accepted solutions are saved by the Chrome extension, or paste code with Edit.'),
                            'voice' => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                DictateNotes(item: item, onSaved: (saved) => setState(() => _item = saved)),
                                const SizedBox(height: 22),
                                const SectionLabel('Recordings'),
                                const SizedBox(height: 10),
                                Surface(child: VoiceNotes(problemId: widget.id)),
                              ]),
                            _ => hasNote
                                ? NoteView(item, showCode: false)
                                : _empty(context, 'No notes yet', 'Tap Add notes to write the approach, the complexity and what tripped you up, or explain it out loud in the Voice tab.'),
                          },
                        ),
                      ),
                    ]),
                  ),
                ),
              ]),
      ),
    );
  }

  Widget _empty(BuildContext context, String title, String body) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 28),
      child: Column(children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
        const SizedBox(height: 6),
        Text(body, textAlign: TextAlign.center, style: TextStyle(color: c.muted)),
      ]),
    );
  }
}
