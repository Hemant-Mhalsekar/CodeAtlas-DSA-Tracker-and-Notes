import 'package:flutter/material.dart';

import '../home_widget_sync.dart';
import '../reminders.dart';
import '../state.dart';

/// Daily revision reminder and the home-screen widget.
class RemindersScreen extends StatefulWidget {
  const RemindersScreen({super.key});

  @override
  State<RemindersScreen> createState() => _RemindersScreenState();
}

class _RemindersScreenState extends State<RemindersScreen> {
  bool _busy = false;

  Future<void> _toggle(bool on) async {
    final prefs = AppScope.read(context).prefs;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    if (on && !await Reminders.instance.requestPermission()) {
      messenger.showSnackBar(const SnackBar(content: Text('Notifications are blocked. Allow them for CodeAtlas in Android settings, then try again.')));
      if (mounted) setState(() => _busy = false);
      return;
    }
    await Reminders.instance.setDaily(prefs, enabled: on);
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _pickTime() async {
    final prefs = AppScope.read(context).prefs;
    final picked = await showTimePicker(context: context, initialTime: Reminders.instance.time(prefs));
    if (picked == null) return;
    await Reminders.instance.setDaily(prefs, enabled: true, at: picked);
    if (mounted) setState(() {});
  }

  Future<void> _addWidget() async {
    final messenger = ScaffoldMessenger.of(context);
    if (!await pinHomeWidget()) {
      messenger.showSnackBar(const SnackBar(content: Text('Long-press your home screen, tap Widgets, then find CodeAtlas.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final prefs = AppScope.of(context).prefs;
    final on = Reminders.instance.enabled(prefs);
    final time = Reminders.instance.time(prefs);
    return Scaffold(
      appBar: AppBar(title: const Text('Reminders & widget')),
      body: SafeArea(
        top: false,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Card(
            margin: EdgeInsets.zero,
            child: Column(children: [
              SwitchListTile(
                value: on,
                onChanged: _busy ? null : _toggle,
                secondary: const Icon(Icons.notifications_active_outlined),
                title: const Text('Daily revision reminder'),
                subtitle: const Text("Says how many problems are due, or nudges you to keep the streak."),
              ),
              ListTile(
                enabled: on,
                leading: const Icon(Icons.schedule_rounded),
                title: const Text('Time'),
                trailing: Text(time.format(context), style: TextStyle(fontWeight: FontWeight.w700, color: on ? scheme.primary : scheme.outline)),
                onTap: on ? _pickTime : null,
              ),
            ]),
          ),
          const SizedBox(height: 8),
          Text('The count comes from the last time you opened Today, so open the app now and then to keep it right.',
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
          const SizedBox(height: 24),
          Card(
            margin: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.widgets_outlined),
              title: const Text('Add the home-screen widget'),
              subtitle: const Text("Cards due, your streak and today's plan at a glance."),
              trailing: const Icon(Icons.add_rounded),
              onTap: _addWidget,
            ),
          ),
          const SizedBox(height: 8),
          Text('The widget refreshes whenever you open CodeAtlas.', style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
        ]),
      ),
    );
  }
}
