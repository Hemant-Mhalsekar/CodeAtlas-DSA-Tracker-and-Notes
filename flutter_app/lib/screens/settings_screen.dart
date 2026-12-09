import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';
import 'reminders_screen.dart';

/// App settings: version and updates, appearance, notifications, account.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  @override
  void initState() {
    super.initState();
    // Opening Settings always checks, so the answer here is fresh.
    WidgetsBinding.instance.addPostFrameCallback((_) => AppScope.read(context).checkForUpdate(manual: true));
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
    final scheme = Theme.of(context).colorScheme;
    final versionText = appVersion == 'dev' ? 'Development build' : 'Version $appVersion${appBuild > 0 ? ' (build $appBuild)' : ''}';

    Widget header(String text) => Padding(
          padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
          child: Text(text.toUpperCase(), style: TextStyle(fontSize: 11.5, letterSpacing: 0.8, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant)),
        );

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: SafeArea(
        top: false,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 32), children: [
          // ---- App & updates ----
          Panel(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Container(
                  width: 52,
                  height: 52,
                  decoration: BoxDecoration(gradient: const LinearGradient(colors: [brand, brandLight]), borderRadius: BorderRadius.circular(14)),
                  child: const Icon(Icons.explore_rounded, color: Colors.white, size: 28),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('CodeAtlas for Android', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    const SizedBox(height: 2),
                    Text(versionText, style: TextStyle(color: scheme.onSurfaceVariant)),
                  ]),
                ),
              ]),
              const SizedBox(height: 14),
              _UpdateRow(app: app),
            ]),
          ),

          header('Appearance'),
          Panel(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Row(children: [
              const Expanded(child: Text('Theme')),
              SegmentedButton<ThemeMode>(
                showSelectedIcon: false,
                style: const ButtonStyle(visualDensity: VisualDensity.compact),
                segments: const [
                  ButtonSegment(value: ThemeMode.system, label: Text('Auto')),
                  ButtonSegment(value: ThemeMode.light, label: Text('Light')),
                  ButtonSegment(value: ThemeMode.dark, label: Text('Dark')),
                ],
                selected: {app.themeMode},
                onSelectionChanged: (s) => app.setTheme(s.first),
              ),
            ]),
          ),

          header('Notifications'),
          Panel(
            padding: EdgeInsets.zero,
            child: ListTile(
              leading: const Icon(Icons.notifications_active_outlined),
              title: const Text('Reminders & widget'),
              subtitle: const Text('Daily revision reminder, home-screen widget'),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RemindersScreen())),
            ),
          ),

          header('Account'),
          Panel(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(children: [
              ListTile(
                leading: const Icon(Icons.person_outline_rounded),
                title: Text((app.user?['displayName'] as String?)?.trim().isNotEmpty == true ? app.user!['displayName'] as String : '@${app.user?['username'] ?? ''}'),
                subtitle: Text(app.user?['email'] as String? ?? ''),
              ),
              ListTile(
                leading: const Icon(Icons.public_rounded),
                title: const Text('Open the website'),
                subtitle: const Text('Edit your profile, connect LeetCode, export data'),
                trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                onTap: () => openLink(websiteUrl),
              ),
              ListTile(
                leading: Icon(Icons.logout_rounded, color: scheme.error),
                title: Text('Sign out', style: TextStyle(color: scheme.error)),
                onTap: _signOut,
              ),
            ]),
          ),

          header('About'),
          Panel(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(children: [
              ListTile(
                leading: const Icon(Icons.new_releases_outlined),
                title: const Text("What's new"),
                subtitle: const Text('Release notes for every version'),
                trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                onTap: () => openLink('$repoUrl/releases'),
              ),
              ListTile(
                leading: const Icon(Icons.bug_report_outlined),
                title: const Text('Report a problem'),
                subtitle: Text('Opens a GitHub issue · $versionText'),
                trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                onTap: () => openLink('$repoUrl/issues/new?title=${Uri.encodeComponent('[Android $appVersion] ')}'),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// "You're up to date" / "Version X is ready" / "Couldn't check", with the matching button.
class _UpdateRow extends StatelessWidget {
  const _UpdateRow({required this.app});
  final AppState app;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final checked = app.updateCheckedAt;
    final when = checked == null ? '' : ' · checked ${checked.hour.toString().padLeft(2, '0')}:${checked.minute.toString().padLeft(2, '0')}';
    final (IconData icon, Color color, String text) = switch (app.updateStatus) {
      UpdateStatus.checking => (Icons.sync_rounded, scheme.primary, 'Checking for updates…'),
      UpdateStatus.available => (Icons.system_update_rounded, scheme.primary, 'Version ${app.update?['version']} is ready to install'),
      UpdateStatus.upToDate => (Icons.check_circle_rounded, difficultyColorOf(context, 'EASY'), "You're on the latest version$when"),
      UpdateStatus.failed => (Icons.cloud_off_rounded, scheme.error, "Couldn't check for updates$when"),
      UpdateStatus.idle => (Icons.update_rounded, scheme.onSurfaceVariant, appVersion == 'dev' ? 'Update checks are off in development builds' : 'Not checked yet'),
    };
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          if (app.updateStatus == UpdateStatus.checking)
            const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
          else
            Icon(icon, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600))),
        ]),
        const SizedBox(height: 10),
        if (app.updateStatus == UpdateStatus.available) ...[
          FilledButton.icon(
            onPressed: () => openLink(app.update!['downloadUrl'] as String),
            icon: const Icon(Icons.download_rounded),
            label: Text('Download ${app.update?['version']}'),
          ),
          const SizedBox(height: 6),
          Text('Open the download when it finishes. It installs over this version and keeps you signed in.',
              style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
        ] else
          OutlinedButton.icon(
            onPressed: appVersion == 'dev' || app.updateStatus == UpdateStatus.checking ? null : () => app.checkForUpdate(manual: true),
            icon: const Icon(Icons.refresh_rounded),
            label: const Text('Check for updates'),
          ),
        if (app.updateStatus == UpdateStatus.failed) ...[
          const SizedBox(height: 6),
          TextButton(onPressed: () => openLink('$repoUrl/releases'), child: const Text('Open the releases page instead')),
        ],
      ]),
    );
  }
}
