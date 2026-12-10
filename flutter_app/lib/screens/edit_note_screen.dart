import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

/// Edit a problem's notes, status, patterns and mistakes. Pops with the saved problem.
class EditNoteScreen extends StatefulWidget {
  const EditNoteScreen({super.key, required this.item});
  final Json item;

  @override
  State<EditNoteScreen> createState() => _EditNoteScreenState();
}

const _noteFields = ['approach', 'timeComplexity', 'spaceComplexity', 'insights', 'pitfalls', 'code', 'codeLanguage'];

class _EditNoteScreenState extends State<EditNoteScreen> {
  late final Map<String, TextEditingController> _note;
  late final TextEditingController _quick;
  final _newPattern = TextEditingController();
  final _newMistake = TextEditingController();
  late String _status;
  late bool _favorite;
  late List<String> _patterns;
  late List<String> _mistakes;
  bool _dirty = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final note = Map<String, dynamic>.from((widget.item['note'] as Map?) ?? const {});
    _note = {for (final k in _noteFields) k: TextEditingController(text: note[k] is String ? note[k] as String : '')};
    _quick = TextEditingController(text: widget.item['notes'] as String? ?? '');
    _status = widget.item['status'] as String? ?? 'SOLVED';
    _favorite = widget.item['favorite'] == true;
    _patterns = ((widget.item['patterns'] as List?) ?? const []).cast<String>().toList();
    _mistakes = ((widget.item['mistakes'] as List?) ?? const []).cast<String>().toList();
    for (final c in [..._note.values, _quick]) {
      c.addListener(_markDirty);
    }
  }

  @override
  void dispose() {
    for (final c in [..._note.values, _quick, _newPattern, _newMistake]) {
      c.dispose();
    }
    super.dispose();
  }

  void _markDirty() {
    if (!_dirty) setState(() => _dirty = true);
  }

  void _change(VoidCallback fn) => setState(() {
        fn();
        _dirty = true;
      });

  Future<void> _save() async {
    final api = AppScope.read(context).api;
    final app = AppScope.read(context);
    setState(() => _saving = true);
    try {
      final quick = _quick.text.trim();
      final saved = await api.patch('/problems/${widget.item['id']}', {
        'notes': quick.isEmpty ? null : _quick.text,
        // Empty strings remove a field on the server.
        'note': {for (final e in _note.entries) e.key: e.value.text.trim().isEmpty ? '' : e.value.text},
        'status': _status,
        'favorite': _favorite,
        'patterns': _patterns,
        'mistakes': _mistakes,
      });
      app.dataChanged();
      if (!mounted) return;
      _dirty = false;
      Navigator.of(context).pop(Map<String, dynamic>.from(saved as Map));
    } on ApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<bool> _confirmDiscard() async {
    final discard = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Discard changes?'),
        content: const Text("Your edits haven't been saved."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep editing')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Discard')),
        ],
      ),
    );
    return discard == true;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final problem = Map<String, dynamic>.from((widget.item['problem'] as Map?) ?? const {});
    final mistakeOptions = {...mistakePresets, ..._mistakes}.toList();

    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final navigator = Navigator.of(context);
        if (await _confirmDiscard()) {
          _dirty = false;
          navigator.pop();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(problemTitle(problem), overflow: TextOverflow.ellipsis),
          actions: [
            IconButton(
              tooltip: _favorite ? 'Remove from favourites' : 'Add to favourites',
              onPressed: () => _change(() => _favorite = !_favorite),
              icon: Icon(_favorite ? Icons.star_rounded : Icons.star_outline_rounded, color: _favorite ? difficultyColorOf(context, 'MEDIUM') : null),
            ),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: FilledButton(
                onPressed: _saving || !_dirty ? null : _save,
                child: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Save'),
              ),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            children: [
              _label(context, 'Status'),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: [for (final e in statusLabels.entries) ButtonSegment(value: e.key, label: Text(e.value, style: const TextStyle(fontSize: 12.5)))],
                selected: {_status},
                onSelectionChanged: (s) => _change(() => _status = s.first),
              ),
              _label(context, 'Patterns'),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final p in _patterns) InputChip(label: Text(p), onDeleted: () => _change(() => _patterns.remove(p))),
                ActionChip(avatar: const Icon(Icons.add_rounded, size: 18), label: const Text('Add'), onPressed: _addPattern),
              ]),
              _label(context, 'Mistakes'),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final m in mistakeOptions)
                  FilterChip(
                    label: Text(m),
                    selected: _mistakes.contains(m),
                    onSelected: (on) => _change(() {
                      if (on) {
                        _mistakes.add(m);
                      } else {
                        _mistakes.remove(m);
                      }
                    }),
                  ),
                ActionChip(avatar: const Icon(Icons.add_rounded, size: 18), label: const Text('Other'), onPressed: _addMistake),
              ]),
              _label(context, 'Approach'),
              _field(_note['approach']!, 'How you solved it. Markdown works: **bold**, `code`, - lists', lines: 5),
              _label(context, 'Complexity'),
              Row(children: [
                Expanded(child: _field(_note['timeComplexity']!, 'Time, e.g. O(n)')),
                const SizedBox(width: 10),
                Expanded(child: _field(_note['spaceComplexity']!, 'Space, e.g. O(1)')),
              ]),
              _label(context, 'Key insights'),
              _field(_note['insights']!, 'The trick that makes it work', lines: 3),
              _label(context, 'Pitfalls'),
              _field(_note['pitfalls']!, 'Edge cases and traps', lines: 3),
              _label(context, 'Quick notes'),
              _field(_quick, 'Anything else', lines: 3),
              const SizedBox(height: 8),
              Theme(
                data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                child: ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text('Code', style: TextStyle(fontWeight: FontWeight.w700, color: scheme.onSurface)),
                  subtitle: Text(_note['code']!.text.trim().isEmpty ? 'Usually saved from LeetCode by the extension' : 'Saved', style: const TextStyle(fontSize: 12)),
                  children: [
                    _field(_note['codeLanguage']!, 'Language, e.g. java'),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _note['code'],
                      maxLines: 14,
                      minLines: 6,
                      style: const TextStyle(fontFamily: 'JetBrainsMono', fontSize: 13),
                      decoration: const InputDecoration(hintText: 'Paste code'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _label(BuildContext context, String text) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 8),
        child: Text(text, style: const TextStyle(fontWeight: FontWeight.w700)),
      );

  Widget _field(TextEditingController c, String hint, {int lines = 1}) => TextField(
        controller: c,
        minLines: lines,
        maxLines: lines == 1 ? 1 : lines + 6,
        textCapitalization: TextCapitalization.sentences,
        decoration: InputDecoration(hintText: hint),
      );

  Future<void> _addPattern() async {
    final suggestions = commonPatterns.where((p) => !_patterns.contains(p)).toList();
    final picked = await _pick('Add a pattern', suggestions, _newPattern);
    if (picked != null && !_patterns.contains(picked)) _change(() => _patterns.add(picked));
  }

  Future<void> _addMistake() async {
    final picked = await _pick('Add a mistake', const [], _newMistake);
    if (picked != null && !_mistakes.contains(picked)) _change(() => _mistakes.add(picked));
  }

  /// A sheet with a text box and optional suggestions. Returns the chosen text.
  Future<String?> _pick(String title, List<String> suggestions, TextEditingController controller) {
    controller.clear();
    return showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (c) => Padding(
        padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(c).viewInsets.bottom),
        child: SafeArea(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              autofocus: suggestions.isEmpty,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.done,
              onSubmitted: (v) => Navigator.pop(c, v.trim().isEmpty ? null : v.trim()),
              decoration: InputDecoration(
                hintText: 'Type your own',
                suffixIcon: IconButton(
                  icon: const Icon(Icons.check_rounded),
                  onPressed: () => Navigator.pop(c, controller.text.trim().isEmpty ? null : controller.text.trim()),
                ),
              ),
            ),
            if (suggestions.isNotEmpty) ...[
              const SizedBox(height: 12),
              Flexible(
                child: SingleChildScrollView(
                  child: Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final s in suggestions) ActionChip(label: Text(s), onPressed: () => Navigator.pop(c, s)),
                  ]),
                ),
              ),
            ],
          ]),
        ),
      ),
    );
  }
}
