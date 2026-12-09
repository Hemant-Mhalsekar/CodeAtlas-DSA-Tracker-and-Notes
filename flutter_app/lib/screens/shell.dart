import 'package:flutter/material.dart';

import '../state.dart';
import 'log_screen.dart';
import 'notes_screen.dart';
import 'progress_screen.dart';
import 'revise_screen.dart';
import 'today_screen.dart';

/// The four tabs: Today, Revise, Notes, Progress.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  int _tab = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => _sync());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sync();
  }

  /// Sends ratings made offline and checks the session is still valid.
  Future<void> _sync() async {
    final app = AppScope.read(context);
    await app.api.flushPendingReviews();
    await app.refreshUser();
    if (app.update == null) await app.checkForUpdate();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _tab,
        children: [
          TodayScreen(onRevise: () => setState(() => _tab = 1)),
          const ReviseScreen(),
          const NotesScreen(),
          const ProgressScreen(),
        ],
      ),
      floatingActionButton: _tab == 0 || _tab == 2
          ? FloatingActionButton.extended(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LogScreen())),
              icon: const Icon(Icons.add_task_rounded),
              label: const Text('Log solve'),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.event_available_outlined), selectedIcon: Icon(Icons.event_available), label: 'Today'),
          NavigationDestination(icon: Icon(Icons.layers_outlined), selectedIcon: Icon(Icons.layers), label: 'Revise'),
          NavigationDestination(icon: Icon(Icons.menu_book_outlined), selectedIcon: Icon(Icons.menu_book), label: 'Notes'),
          NavigationDestination(icon: Icon(Icons.trending_up_outlined), selectedIcon: Icon(Icons.trending_up), label: 'Progress'),
        ],
      ),
    );
  }
}
