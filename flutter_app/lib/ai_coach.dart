import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'state.dart';
import 'ui.dart';
import 'widgets.dart';

/// Hints, "why this pattern" and a note review for one problem, in a bottom sheet.
Future<void> showAiCoach(BuildContext context, String problemId) => showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (_) => _AiSheet(problemId: problemId),
    );

/// The mistake coach: looks at every mistake you tagged.
Future<void> showMistakeCoach(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (_) => const _AiSheet(),
    );

class _AiSheet extends StatefulWidget {
  const _AiSheet({this.problemId});

  /// Null for the mistake coach.
  final String? problemId;

  @override
  State<_AiSheet> createState() => _AiSheetState();
}

class _AiSheetState extends State<_AiSheet> {
  String _mode = 'hint';
  int _level = 1;
  bool _busy = false;
  String? _answer;
  String? _error;
  bool _cached = false;
  bool _shared = false;
  int? _remaining;
  int? _limit;

  bool get _isMistakes => widget.problemId == null;

  Future<void> _ask({bool refresh = false}) async {
    final api = AppScope.read(context).api;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final path = _isMistakes ? '/ai/mistakes' : '/ai/problems/${widget.problemId}/$_mode';
      final body = <String, dynamic>{'refresh': refresh, if (!_isMistakes && _mode == 'hint') 'level': _level};
      final r = Map<String, dynamic>.from(await api.post(path, body) as Map);
      if (!mounted) return;
      setState(() {
        _answer = r['content'] as String?;
        _cached = r['cached'] == true;
        _shared = r['shared'] == true;
        _remaining = (r['remaining'] as num?)?.toInt();
        _limit = (r['limit'] as num?)?.toInt();
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _setMode(String m) => setState(() {
        _mode = m;
        _answer = null;
        _error = null;
      });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final description = _isMistakes
        ? "Looks at the mistakes you've tagged and suggests what to change."
        : switch (_mode) {
            'pattern' => 'Which pattern solves this, what gives it away, and how to spot it next time.',
            'review' => 'Checks your approach and complexity and points out gaps in your notes.',
            _ => 'Stuck? Start with a small nudge; take a bigger hint only if you need it.',
          };
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.8),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Icon(Icons.auto_awesome_rounded, color: c.accent),
              const SizedBox(width: 8),
              Text(_isMistakes ? 'Mistake coach' : 'AI coach', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
            ]),
            const SizedBox(height: 14),
            if (!_isMistakes) ...[
              Segmented<String>(
                options: const [('hint', 'Hint'), ('pattern', 'Pattern'), ('review', 'Review')],
                value: _mode,
                onChanged: _setMode,
              ),
              const SizedBox(height: 12),
            ],
            Text(description, style: TextStyle(fontSize: 13.5, color: c.ink2)),
            if (!_isMistakes && _mode == 'hint') ...[
              const SizedBox(height: 12),
              Wrap(spacing: 8, children: [
                for (final (l, label) in const [(1, 'Nudge'), (2, 'Bigger hint'), (3, 'Approach')])
                  ChoicePill(label: label, selected: _level == l, onTap: () => setState(() => _level = l)),
              ]),
            ],
            const SizedBox(height: 14),
            AppButton(
              label: _isMistakes ? 'Coach me' : switch (_mode) { 'pattern' => 'Explain', 'review' => 'Review my notes', _ => 'Get hint' },
              icon: Icons.auto_awesome_rounded,
              kind: ButtonKind.accent,
              busy: _busy,
              height: 50,
              onTap: () => _ask(),
            ),
            const SizedBox(height: 14),
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 250),
              child: _error != null
                  ? Container(
                      key: const ValueKey('error'),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: c.badBg, borderRadius: BorderRadius.circular(12)),
                      child: Text(_error!, style: TextStyle(color: c.badInk)),
                    )
                  : _answer == null
                      ? const SizedBox(key: ValueKey('empty'))
                      : Column(key: ValueKey(_answer), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                          Surface(color: c.bg, child: Markdown(_answer!)),
                          const SizedBox(height: 8),
                          Row(children: [
                            Expanded(
                              child: Text(
                                _cached ? (_shared ? 'Shared answer · free' : 'Saved answer · free') : '${_remaining ?? '?'} of ${_limit ?? '?'} AI requests left today',
                                style: TextStyle(fontSize: 12, color: c.muted),
                              ),
                            ),
                            TextButton.icon(
                              onPressed: _busy || _remaining == 0 ? null : () => _ask(refresh: true),
                              icon: const Icon(Icons.refresh_rounded, size: 18),
                              label: const Text('Ask again'),
                            ),
                          ]),
                        ]),
            ),
          ]),
        ),
      ),
    );
  }
}
