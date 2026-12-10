import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../home_widget_sync.dart';
import '../reminders.dart';
import '../state.dart';
import '../ui.dart';
import '../widgets.dart';

/// Settings: updates, reminders and widget, theme, account, about.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    // Opening Settings always checks, so the answer here is fresh.
    WidgetsBinding.instance.addPostFrameCallback((_) => AppScope.read(context).checkForUpdate(manual: true));
  }

  Future<void> _toggleReminder(bool on) async {
    final prefs = AppScope.read(context).prefs;
    setState(() => _busy = true);
    if (on && !await Reminders.instance.requestPermission()) {
      if (mounted) {
        toast(context, 'Notifications are blocked. Allow them for CodeAtlas in Android settings, then try again.');
        setState(() => _busy = false);
      }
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
    if (!await pinHomeWidget() && mounted) toast(context, 'Long-press your home screen, tap Widgets, then find CodeAtlas.');
  }

  Future<void> _signOut() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Sign out?'),
        content: const Text('Your notes stay safe in your account. Anything saved for offline use is removed from this phone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Sign out')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final app = AppScope.read(context);
    Navigator.of(context).popUntil((r) => r.isFirst);
    await app.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final c = context.c;
    final prefs = app.prefs;
    final reminderOn = Reminders.instance.enabled(prefs);
    final versionText = appVersion == 'dev' ? 'Development build' : 'Version $appVersion${appBuild > 0 ? ' (build $appBuild)' : ''}';
    final user = app.user ?? const {};

    Widget row(String title, {String? sub, Widget? trailing, VoidCallback? onTap, bool first = false, Color? color}) => Pressable(
          scale: 0.99,
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.fromLTRB(16, 10, 14, 10),
            decoration: BoxDecoration(border: first ? null : Border(top: BorderSide(color: c.line))),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: color ?? c.ink)),
                  if (sub != null) ...[const SizedBox(height: 2), Text(sub, style: TextStyle(fontSize: 12, color: c.muted))],
                ]),
              ),
              if (trailing != null) trailing,
            ]),
          ),
        );

    Widget group(String title, List<Widget> rows) => Padding(
          padding: const EdgeInsets.only(top: 22),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            SectionLabel(title),
            Surface(padding: EdgeInsets.zero, child: Column(children: rows)),
          ]),
        );

    final chevron = Icon(Icons.chevron_right_rounded, color: c.faint);

    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          const BackHeader(title: 'Settings'),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 32), children: [
              _UpdateCard(app: app, versionText: versionText),
              group('Reminders', [
                row('Daily revision reminder',
                    sub: 'Says how many problems are due',
                    first: true,
                    trailing: Switch(value: reminderOn, onChanged: _busy ? null : _toggleReminder)),
                AnimatedOpacity(
                  duration: const Duration(milliseconds: 200),
                  opacity: reminderOn ? 1 : 0.45,
                  child: row('Time',
                      onTap: reminderOn ? _pickTime : null,
                      trailing: Text(Reminders.instance.time(prefs).format(context), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: c.accent))),
                ),
                row('Home-screen widget', sub: "Cards due, streak and today's plan", onTap: _addWidget, trailing: Text('Add', style: TextStyle(fontWeight: FontWeight.w600, color: c.accent))),
              ]),
              group('Appearance', [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 10, 10, 10),
                  child: Row(children: [
                    const Expanded(child: Text('Theme', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500))),
                    SizedBox(
                      width: 190,
                      child: Segmented<ThemeMode>(
                        height: 36,
                        options: const [(ThemeMode.system, 'Auto'), (ThemeMode.light, 'Light'), (ThemeMode.dark, 'Dark')],
                        value: app.themeMode,
                        onChanged: app.setTheme,
                      ),
                    ),
                  ]),
                ),
              ]),
              group('Account', [
                row(
                  (user['displayName'] as String?)?.trim().isNotEmpty == true ? user['displayName'] as String : '@${user['username'] ?? ''}',
                  sub: user['email'] as String?,
                  first: true,
                ),
                row('Open the website', sub: 'Profile, LeetCode link, export your data', onTap: () => openLink(websiteUrl), trailing: chevron),
                row('Sign out', color: c.hard, onTap: _signOut),
              ]),
              group('About', [
                row("What's new", sub: 'Release notes for every version', first: true, onTap: () => openLink('$repoUrl/releases'), trailing: chevron),
                row('Report a problem', sub: 'Opens a GitHub issue', onTap: () => openLink('$repoUrl/issues/new?title=${Uri.encodeComponent('[Android $appVersion] ')}'), trailing: chevron),
              ]),
              const SizedBox(height: 18),
              Text('CodeAtlas for Android · $versionText', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: c.muted)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// The version, and whether an update is ready.
class _UpdateCard extends StatelessWidget {
  const _UpdateCard({required this.app, required this.versionText});
  final AppState app;
  final String versionText;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final status = app.updateStatus;
    final checked = app.updateCheckedAt;
    final when = checked == null ? '' : ' · checked ${checked.hour.toString().padLeft(2, '0')}:${checked.minute.toString().padLeft(2, '0')}';
    final available = status == UpdateStatus.available;
    final title = switch (status) {
      UpdateStatus.available => 'Update available',
      UpdateStatus.checking => 'Checking for updates…',
      UpdateStatus.upToDate => "You're up to date",
      UpdateStatus.failed => "Couldn't check for updates",
      UpdateStatus.idle => 'CodeAtlas for Android',
    };
    final sub = switch (status) {
      UpdateStatus.available => 'You have $appVersion · ${app.update?['version']} is ready',
      UpdateStatus.upToDate => '$versionText$when',
      UpdateStatus.failed => 'Check your connection$when',
      _ => versionText,
    };
    final fg = available ? Colors.white : c.ink;
    final subColor = available ? Colors.white.withValues(alpha: 0.75) : c.muted;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 250),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: available ? c.hero : c.surface,
        borderRadius: BorderRadius.circular(20),
        border: available ? null : Border.all(color: c.line),
      ),
      child: Row(children: [
        Container(
          width: 46,
          height: 46,
          decoration: BoxDecoration(color: c.accent, borderRadius: BorderRadius.circular(14)),
          child: status == UpdateStatus.checking
              ? const Padding(padding: EdgeInsets.all(13), child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
              : Icon(available ? Icons.system_update_rounded : Icons.explore_rounded, color: Colors.white),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: fg)),
            const SizedBox(height: 2),
            Text(sub, style: TextStyle(fontSize: 12.5, color: subColor)),
          ]),
        ),
        const SizedBox(width: 8),
        if (available)
          Pressable(
            onTap: () => openLink(app.update!['downloadUrl'] as String),
            child: Container(
              height: 40,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
              child: const Text('Install', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF17171A))),
            ),
          )
        else if (appVersion != 'dev')
          IconButton(
            tooltip: 'Check for updates',
            onPressed: status == UpdateStatus.checking ? null : () => app.checkForUpdate(manual: true),
            icon: Icon(Icons.refresh_rounded, color: c.muted),
          ),
      ]),
    );
  }
}
