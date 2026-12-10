import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../state.dart';
import '../ui.dart';
import 'notes_screen.dart';
import 'quick_add.dart';
import 'revise_screen.dart';
import 'today_screen.dart';
import 'you_screen.dart';

/// Lets any screen inside the shell switch tabs (the avatar opens You).
class ShellScope extends InheritedWidget {
  const ShellScope({super.key, required this.goTo, required this.tab, required super.child});
  final ValueChanged<int> goTo;
  final int tab;

  static ShellScope? maybeOf(BuildContext context) => context.dependOnInheritedWidgetOfExactType<ShellScope>();

  @override
  bool updateShouldNotify(ShellScope old) => old.tab != tab;
}

const youTab = 3;

/// Today · Revise · (+) · Notes · You.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  int _tab = 0;
  late final AnimationController _fade = AnimationController(vsync: this, duration: const Duration(milliseconds: 220), value: 1);

  // Built once so switching tabs keeps each tab's scroll position and data.
  final _pages = const [TodayScreen(), ReviseScreen(), NotesScreen(), YouScreen()];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _sync());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _fade.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sync();
  }

  /// Sends ratings made offline, checks the session is still valid and looks for updates.
  Future<void> _sync() async {
    final app = AppScope.read(context);
    await app.api.flushPendingReviews();
    await app.refreshUser();
    if (app.update == null) await app.checkForUpdate();
  }

  void _goTo(int tab) {
    if (tab == _tab) return;
    HapticFeedback.selectionClick();
    setState(() => _tab = tab);
    _fade.forward(from: 0.4);
  }

  @override
  Widget build(BuildContext context) {
    return ShellScope(
      goTo: _goTo,
      tab: _tab,
      child: Scaffold(
        body: FadeTransition(
          opacity: CurvedAnimation(parent: _fade, curve: Curves.easeOut),
          child: IndexedStack(index: _tab, children: _pages),
        ),
        bottomNavigationBar: _BottomBar(tab: _tab, onTab: _goTo, onAdd: () => showQuickAdd(context)),
      ),
    );
  }
}

class _BottomBar extends StatelessWidget {
  const _BottomBar({required this.tab, required this.onTab, required this.onAdd});
  final int tab;
  final ValueChanged<int> onTab;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    Widget item(int index, IconData icon, IconData selected, String label) {
      final on = tab == index;
      return Expanded(
        child: Semantics(
          button: true,
          selected: on,
          label: label,
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => onTab(index),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              AnimatedScale(
                scale: on ? 1.08 : 1,
                duration: const Duration(milliseconds: 200),
                curve: Curves.easeOutBack,
                child: Icon(on ? selected : icon, size: 24, color: on ? c.ink : c.faint),
              ),
              const SizedBox(height: 4),
              ExcludeSemantics(
                child: AnimatedDefaultTextStyle(
                  duration: const Duration(milliseconds: 180),
                  style: TextStyle(fontFamily: 'Inter', fontSize: 11, fontWeight: on ? FontWeight.w600 : FontWeight.w500, color: on ? c.ink : c.faint),
                  child: Text(label),
                ),
              ),
            ]),
          ),
        ),
      );
    }

    return DecoratedBox(
      decoration: BoxDecoration(color: c.surface, border: Border(top: BorderSide(color: c.line))),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 66,
          child: Row(children: [
            item(0, Icons.event_note_outlined, Icons.event_note_rounded, 'Today'),
            item(1, Icons.style_outlined, Icons.style_rounded, 'Revise'),
            Expanded(
              child: Center(
                child: Tooltip(
                  message: 'Quick actions',
                  child: Pressable(
                    onTap: onAdd,
                    haptic: true,
                    scale: 0.9,
                    child: Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: c.accent,
                        shape: BoxShape.circle,
                        boxShadow: [BoxShadow(color: c.accent.withValues(alpha: 0.35), blurRadius: 14, offset: const Offset(0, 5))],
                      ),
                      child: const Icon(Icons.add_rounded, color: Colors.white, size: 28),
                    ),
                  ),
                ),
              ),
            ),
            item(2, Icons.description_outlined, Icons.description_rounded, 'Notes'),
            item(youTab, Icons.person_outline_rounded, Icons.person_rounded, 'You'),
          ]),
        ),
      ),
    );
  }
}

/// The round initial at the top right of each tab; opens You.
class AvatarButton extends StatelessWidget {
  const AvatarButton({super.key});

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final c = context.c;
    final name = app.firstName;
    return Tooltip(
      message: 'You',
      child: Pressable(
        scale: 0.9,
        onTap: () => ShellScope.maybeOf(context)?.goTo(youTab),
        child: Semantics(
          button: true,
          label: 'Open your profile',
          child: Stack(clipBehavior: Clip.none, children: [
            Container(
              width: 40,
              height: 40,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: c.accentSoft, shape: BoxShape.circle),
              child: Text(name.isEmpty ? '?' : name.characters.first.toUpperCase(), style: TextStyle(color: c.accentInk, fontWeight: FontWeight.w700, fontSize: 15)),
            ),
            if (app.update != null)
              Positioned(right: 0, top: 0, child: Container(width: 10, height: 10, decoration: BoxDecoration(color: c.accent, shape: BoxShape.circle, border: Border.all(color: c.bg, width: 2)))),
          ]),
        ),
      ),
    );
  }
}
