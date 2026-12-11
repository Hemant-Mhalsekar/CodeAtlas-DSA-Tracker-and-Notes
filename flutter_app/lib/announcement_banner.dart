import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'state.dart';
import 'ui.dart';
import 'widgets.dart';

const _hiddenKey = 'hidden_announcement';

/// The admin's message to everyone (maintenance, news), shown on Today until hidden.
class AnnouncementBanner extends StatefulWidget {
  const AnnouncementBanner({super.key});

  @override
  State<AnnouncementBanner> createState() => _AnnouncementBannerState();
}

class _AnnouncementBannerState extends State<AnnouncementBanner> {
  Json? _announcement;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    try {
      final r = await AppScope.read(context).api.get('/announcements/current');
      final a = (r.data as Map?)?['announcement'];
      if (a is! Map) {
        if (mounted) setState(() => _announcement = null);
        return;
      }
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getString(_hiddenKey) == a['id']) return;
      if (mounted) setState(() => _announcement = Map<String, dynamic>.from(a));
    } catch (_) {
      // Offline or an old server: no banner.
    }
  }

  Future<void> _hide() async {
    final id = _announcement?['id'] as String?;
    setState(() => _announcement = null);
    if (id != null) await (await SharedPreferences.getInstance()).setString(_hiddenKey, id);
  }

  @override
  Widget build(BuildContext context) {
    final a = _announcement;
    if (a == null) return const SizedBox.shrink();
    final c = context.c;
    final warn = a['tone'] == 'warning';
    final link = a['link'] as String?;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Surface(
        color: warn ? c.warnBg : c.accentSoft,
        border: false,
        padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
        onTap: link == null ? null : () => openLink(link),
        child: Row(children: [
          Icon(warn ? Icons.warning_amber_rounded : Icons.campaign_outlined, color: warn ? c.warnInk : c.accent, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text('${a['message']}${link != null ? '  Tap to learn more.' : ''}', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: warn ? c.warnInk : c.accentInk))),
          IconButton(onPressed: _hide, icon: const Icon(Icons.close_rounded, size: 18), tooltip: 'Hide', visualDensity: VisualDensity.compact),
        ]),
      ),
    );
  }
}
