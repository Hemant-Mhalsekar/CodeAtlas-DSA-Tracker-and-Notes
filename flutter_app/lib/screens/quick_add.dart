import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';
import 'focus_screen.dart';
import 'log_screen.dart';
import 'session_screen.dart';

/// The sheet behind the centre + button.
Future<void> showQuickAdd(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    builder: (sheet) {
      final c = sheet.c;
      void go(Widget page) {
        Navigator.of(sheet).pop();
        push(context, page);
      }

      Widget item(int i, IconData icon, Color tint, String title, String sub, VoidCallback onTap) => Appear(
            index: i,
            child: Pressable(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(children: [
                  Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(14)),
                    child: Icon(icon, color: c.ink, size: 22),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 2),
                      Text(sub, style: TextStyle(fontSize: 13, color: c.muted)),
                    ]),
                  ),
                  Icon(Icons.chevron_right_rounded, color: c.faint),
                ]),
              ),
            ),
          );

      return Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('What do you want to do?', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -0.3)),
          const SizedBox(height: 8),
          item(0, Icons.check_rounded, c.goodBg, 'Log a solve', 'A LeetCode problem, or one from anywhere', () => go(const LogScreen())),
          item(1, Icons.timer_outlined, c.accentSoft, 'Start a focus session', 'Timed practice; we notify you at the end', () => go(const FocusScreen())),
          item(2, Icons.event_available_outlined, c.warnBg, 'Add to plan', 'A task for today or any day', () {
            Navigator.of(sheet).pop();
            showAddTask(context);
          }),
          item(3, Icons.style_outlined, c.sunken, 'Quick revise', 'Flashcards that are due now', () => go(const SessionScreen(deckId: 'due', deckName: 'Due now'))),
          const SizedBox(height: 8),
          AppButton(label: 'Cancel', kind: ButtonKind.secondary, height: 50, onTap: () => Navigator.of(sheet).pop()),
        ]),
      );
    },
  );
}

/// A small sheet to add a task to the plan for a chosen day.
Future<void> showAddTask(BuildContext context, {String? day}) {
  return showModalBottomSheet<void>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    builder: (sheet) => _AddTaskSheet(initialDay: day ?? today()),
  );
}

class _AddTaskSheet extends StatefulWidget {
  const _AddTaskSheet({required this.initialDay});
  final String initialDay;

  @override
  State<_AddTaskSheet> createState() => _AddTaskSheetState();
}

class _AddTaskSheetState extends State<_AddTaskSheet> {
  final _title = TextEditingController();
  late String _day = widget.initialDay;
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final title = _title.text.trim();
    if (title.isEmpty) return;
    final app = AppScope.read(context);
    final nav = Navigator.of(context);
    setState(() => _busy = true);
    try {
      await app.api.post('/plan', {'date': _day, 'kind': 'CUSTOM', 'title': title});
      app.dataChanged();
      nav.pop();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = today();
    final days = [for (var i = 0; i < 7; i++) addDays(t, i)];
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('Add to plan', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        const SizedBox(height: 14),
        TextField(
          controller: _title,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _save(),
          decoration: const InputDecoration(hintText: 'e.g. Revise sliding window'),
        ),
        const SizedBox(height: 14),
        SizedBox(
          height: 34,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: days.length,
            separatorBuilder: (context, i) => const SizedBox(width: 8),
            itemBuilder: (context, i) {
              final d = days[i];
              final label = i == 0 ? 'Today' : i == 1 ? 'Tomorrow' : '${weekdayShort(d)} ${parseDay(d).day}';
              return ChoicePill(label: label, selected: _day == d, onTap: () => setState(() => _day = d));
            },
          ),
        ),
        const SizedBox(height: 18),
        AppButton(label: 'Add', busy: _busy, onTap: _save),
      ]),
    );
  }
}
