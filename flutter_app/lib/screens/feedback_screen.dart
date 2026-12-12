import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../state.dart';
import '../ui.dart';
import '../util.dart';

const _statusLabels = {
  'OPEN': 'Received',
  'PLANNED': 'Planned',
  'IN_PROGRESS': 'Being worked on',
  'DONE': 'Done',
  'WONT_DO': 'Not planned',
};

/// Report a bug, suggest an idea or ask a question, and see replies (same as the website's Feedback page).
class FeedbackScreen extends StatefulWidget {
  const FeedbackScreen({super.key});

  @override
  State<FeedbackScreen> createState() => _FeedbackScreenState();
}

class _FeedbackScreenState extends State<FeedbackScreen> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  String _kind = 'BUG';
  bool _sending = false;
  String? _error;
  List<Json>? _items;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final api = AppScope.read(context).api;
    try {
      final r = await api.get('/feedback', cache: false);
      final data = Map<String, dynamic>.from(r.data as Map);
      final items = ((data['items'] as List?) ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (mounted) setState(() => _items = items);
      if (((data['unread'] as num?) ?? 0) > 0) await api.post('/feedback/seen');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  Future<void> _send() async {
    final title = _title.text.trim();
    final body = _body.text.trim();
    if (title.length < 3) {
      setState(() => _error = 'Add a title of at least 3 characters.');
      return;
    }
    if (body.length < 3) {
      setState(() => _error = 'Add a few words in Details.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await AppScope.read(context).api.post('/feedback', {'kind': _kind, 'title': title, 'body': body, 'page': 'Android app'});
      _title.clear();
      _body.clear();
      if (mounted) toast(context, 'Thanks! Replies show up here.');
      await _load();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final hint = switch (_kind) {
      'BUG' => 'What happened, what you expected, and how to make it happen again.',
      'IDEA' => 'What would you like CodeAtlas to do, and what would it help with?',
      _ => 'Ask anything about using CodeAtlas.',
    };
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          const BackHeader(title: 'Feedback'),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: [
              Text('Found a bug, have an idea, or stuck on something? Tell us here.', style: TextStyle(color: c.ink2, height: 1.4)),
              const SizedBox(height: 16),
              Segmented<String>(
                options: const [('BUG', 'Bug'), ('IDEA', 'Idea'), ('QUESTION', 'Question')],
                value: _kind,
                onChanged: (v) => setState(() => _kind = v),
              ),
              const SizedBox(height: 14),
              TextField(controller: _title, maxLength: 120, decoration: const InputDecoration(labelText: 'Title')),
              const SizedBox(height: 8),
              TextField(controller: _body, minLines: 4, maxLines: 10, maxLength: 4000, decoration: InputDecoration(labelText: 'Details', helperText: hint, helperMaxLines: 2)),
              const SizedBox(height: 12),
              AppButton(label: 'Send', icon: Icons.send_rounded, busy: _sending, onTap: _sending ? null : _send),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: TextStyle(color: c.badInk)),
              ],
              const SizedBox(height: 28),
              const SectionLabel('Your reports'),
              const SizedBox(height: 10),
              if (_items == null)
                const SkeletonList(count: 2, height: 80)
              else if (_items!.isEmpty)
                Text('Nothing sent yet.', style: TextStyle(color: c.muted))
              else
                for (final f in _items!) Padding(padding: const EdgeInsets.only(bottom: 10), child: _report(context, f)),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _report(BuildContext context, Json f) {
    final c = context.c;
    final status = f['status'] as String? ?? 'OPEN';
    final reply = f['reply'] as String?;
    final fresh = f['seenByUser'] == false;
    return Surface(
      color: fresh ? c.accentSoft : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('${f['title']}', style: const TextStyle(fontWeight: FontWeight.w700))),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(color: status == 'DONE' ? c.goodBg : c.sunken, borderRadius: BorderRadius.circular(99)),
            child: Text(_statusLabels[status] ?? status, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: status == 'DONE' ? c.goodInk : c.ink2)),
          ),
        ]),
        const SizedBox(height: 4),
        Text('${f['body']}', maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: c.ink2, fontSize: 13.5)),
        if (reply != null && reply.isNotEmpty) ...[
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Reply from CodeAtlas', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.accent)),
              const SizedBox(height: 4),
              Text(reply, style: const TextStyle(fontSize: 13.5, height: 1.35)),
            ]),
          ),
        ],
        const SizedBox(height: 6),
        Text('Sent ${relativeDay(f['createdAt'] as String?)}', style: TextStyle(fontSize: 12, color: c.muted)),
      ]),
    );
  }
}
