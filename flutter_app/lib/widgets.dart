import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'util.dart';

Future<void> openLink(String url) async {
  await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
}

class DifficultyBadge extends StatelessWidget {
  const DifficultyBadge(this.difficulty, {super.key});
  final String? difficulty;

  @override
  Widget build(BuildContext context) {
    final c = difficultyColor(difficulty, Theme.of(context).brightness);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(99)),
      child: Text(difficultyLabel(difficulty), style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}

class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.color});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final c = color ?? scheme.onSurfaceVariant;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(color: color == null ? scheme.surfaceContainerHighest : c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(99)),
      child: Text(text, style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w500)),
    );
  }
}

/// Message shown in place of content (empty lists, errors).
class MessageView extends StatelessWidget {
  const MessageView({super.key, required this.icon, required this.title, this.body, this.action});
  final IconData icon;
  final String title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 40),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          CircleAvatar(radius: 24, backgroundColor: scheme.primaryContainer, child: Icon(icon, color: scheme.primary)),
          const SizedBox(height: 14),
          Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700), textAlign: TextAlign.center),
          if (body != null) ...[
            const SizedBox(height: 6),
            Text(body!, style: TextStyle(color: scheme.onSurfaceVariant), textAlign: TextAlign.center),
          ],
          if (action != null) ...[const SizedBox(height: 16), action!],
        ],
      ),
    );
  }
}

/// A thin banner when data came from the phone's saved copy.
class OfflineNote extends StatelessWidget {
  const OfflineNote({super.key, this.pending = 0});
  final int pending;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: scheme.inverseSurface, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        Icon(Icons.cloud_off_rounded, size: 16, color: scheme.onInverseSurface),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            pending > 0 ? 'Offline: showing saved data. $pending rating${pending == 1 ? '' : 's'} will sync later.' : 'Offline: showing saved data.',
            style: TextStyle(color: scheme.onInverseSurface, fontSize: 12.5),
          ),
        ),
      ]),
    );
  }
}

// ---- Code with syntax colours (same palette as the website) ----

const _codeBg = Color(0xFF17171D);
const _cText = Color(0xFFE4E4EC);
const _cComment = Color(0xFF6B7089);
const _cKeyword = Color(0xFFC792EA);
const _cString = Color(0xFFC3E88D);
const _cNumber = Color(0xFFF78C6C);
const _cFunction = Color(0xFF82AAFF);
const _cType = Color(0xFFFFCB6B);
const _cPunct = Color(0xFFA6ACCD);

const _keywords = {
  'abstract', 'and', 'as', 'async', 'await', 'auto', 'bool', 'boolean', 'break', 'case', 'catch', 'char', 'class', 'const', 'continue',
  'def', 'default', 'del', 'do', 'double', 'elif', 'else', 'enum', 'except', 'extends', 'false', 'False', 'final', 'finally', 'float',
  'fn', 'for', 'from', 'fun', 'func', 'function', 'go', 'if', 'impl', 'implements', 'import', 'in', 'int', 'interface', 'is', 'lambda',
  'let', 'long', 'match', 'mut', 'new', 'nil', 'None', 'not', 'null', 'nullptr', 'or', 'package', 'pass', 'private', 'protected',
  'public', 'raise', 'return', 'self', 'short', 'static', 'string', 'struct', 'super', 'switch', 'this', 'throw', 'throws', 'true',
  'True', 'try', 'type', 'typeof', 'unsigned', 'use', 'val', 'var', 'vector', 'void', 'while', 'with', 'yield',
};

final _token = RegExp(
  r'(//[^\n]*|#[^\n]*|/\*[\s\S]*?\*/)' // 1 comment
  r'|("(?:\\.|[^"\\\n])*"|' r"'(?:\\.|[^'\\\n])*')" // 2 string
  r'|(\b\d+(?:\.\d+)?\b)' // 3 number
  r'|([A-Za-z_][A-Za-z0-9_]*)' // 4 word
  r'|([{}()\[\];,.<>=+\-*/%!&|^~?:])', // 5 punctuation
);

/// Splits code into coloured spans. `#` comments are only used for Python-like code.
List<TextSpan> highlightCode(String code) {
  final hashComments = RegExp(r'^\s*(def |import |from |class \w+[:(])', multiLine: true).hasMatch(code) && !code.contains('#include');
  final spans = <TextSpan>[];
  var last = 0;
  for (final m in _token.allMatches(code)) {
    if (m.start > last) spans.add(TextSpan(text: code.substring(last, m.start)));
    final text = m[0]!;
    Color? color;
    var italic = false;
    if (m[1] != null) {
      if (text.startsWith('#') && !hashComments) {
        color = _cKeyword; // C/C++ preprocessor line
      } else {
        color = _cComment;
        italic = true;
      }
    } else if (m[2] != null) {
      color = _cString;
    } else if (m[3] != null) {
      color = _cNumber;
    } else if (m[4] != null) {
      final next = m.end < code.length ? code[m.end] : '';
      if (_keywords.contains(text)) {
        color = _cKeyword;
      } else if (next == '(') {
        color = _cFunction;
      } else if (text[0].toUpperCase() == text[0] && text[0].toLowerCase() != text[0]) {
        color = _cType;
      }
    } else if (m[5] != null) {
      color = _cPunct;
    }
    spans.add(TextSpan(text: text, style: color == null ? null : TextStyle(color: color, fontStyle: italic ? FontStyle.italic : null)));
    last = m.end;
  }
  if (last < code.length) spans.add(TextSpan(text: code.substring(last)));
  return spans;
}

class CodeBlock extends StatelessWidget {
  const CodeBlock(this.code, {super.key});
  final String code;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(color: _codeBg, borderRadius: BorderRadius.circular(12)),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.all(12),
        child: SelectableText.rich(
          TextSpan(
            style: const TextStyle(color: _cText, fontFamily: 'monospace', fontSize: 12.5, height: 1.5),
            children: highlightCode(code.replaceAll('\t', '    ')),
          ),
        ),
      ),
    );
  }
}

// ---- A small Markdown renderer for notes (same subset as the website) ----

sealed class MdBlock {}

class MdParagraph extends MdBlock {
  MdParagraph(this.text);
  final String text;
}

class MdList extends MdBlock {
  MdList(this.items, {required this.ordered});
  final List<String> items;
  final bool ordered;
}

class MdCode extends MdBlock {
  MdCode(this.code);
  final String code;
}

final _bullet = RegExp(r'^\s*[-*]\s+');
final _numbered = RegExp(r'^\s*\d+[.)]\s+');

List<MdBlock> parseMarkdown(String src) {
  final lines = src.replaceAll('\r\n', '\n').split('\n');
  final out = <MdBlock>[];
  var i = 0;
  while (i < lines.length) {
    final line = lines[i];
    if (line.trimLeft().startsWith('```')) {
      final code = <String>[];
      i++;
      while (i < lines.length && !lines[i].trimLeft().startsWith('```')) {
        code.add(lines[i++]);
      }
      i++;
      out.add(MdCode(code.join('\n')));
    } else if (_bullet.hasMatch(line) || _numbered.hasMatch(line)) {
      final ordered = _numbered.hasMatch(line);
      final re = ordered ? _numbered : _bullet;
      final items = <String>[];
      while (i < lines.length && re.hasMatch(lines[i])) {
        items.add(lines[i++].replaceFirst(re, ''));
      }
      out.add(MdList(items, ordered: ordered));
    } else if (line.trim().isEmpty) {
      i++;
    } else {
      final para = <String>[];
      while (i < lines.length && lines[i].trim().isNotEmpty && !lines[i].trimLeft().startsWith('```') && !_bullet.hasMatch(lines[i]) && !_numbered.hasMatch(lines[i])) {
        para.add(lines[i++].trim());
      }
      out.add(MdParagraph(para.join('\n')));
    }
  }
  return out;
}

final _inline = RegExp(r'(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)');

List<InlineSpan> inlineSpans(String text, BuildContext context) {
  final scheme = Theme.of(context).colorScheme;
  final spans = <InlineSpan>[];
  var last = 0;
  for (final m in _inline.allMatches(text)) {
    if (m.start > last) spans.add(TextSpan(text: text.substring(last, m.start)));
    final t = m[0]!;
    if (m[1] != null) {
      spans.add(TextSpan(
        text: ' ${t.substring(1, t.length - 1)} ',
        style: TextStyle(fontFamily: 'monospace', fontSize: 13, backgroundColor: scheme.surfaceContainerHighest, color: scheme.onSurface),
      ));
    } else if (m[2] != null) {
      spans.add(TextSpan(text: t.substring(2, t.length - 2), style: TextStyle(fontWeight: FontWeight.w700, color: scheme.onSurface)));
    } else {
      spans.add(TextSpan(text: t.substring(1, t.length - 1), style: const TextStyle(fontStyle: FontStyle.italic)));
    }
    last = m.end;
  }
  if (last < text.length) spans.add(TextSpan(text: text.substring(last)));
  return spans;
}

class Markdown extends StatelessWidget {
  const Markdown(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    final base = TextStyle(fontSize: 15, height: 1.45, color: Theme.of(context).colorScheme.onSurfaceVariant);
    final children = <Widget>[];
    for (final b in parseMarkdown(text)) {
      if (children.isNotEmpty) children.add(const SizedBox(height: 8));
      switch (b) {
        case MdParagraph(:final text):
          children.add(Text.rich(TextSpan(style: base, children: inlineSpans(text, context))));
        case MdCode(:final code):
          children.add(CodeBlock(code));
        case MdList(:final items, :final ordered):
          children.add(Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var k = 0; k < items.length; k++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 3),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SizedBox(width: 22, child: Text(ordered ? '${k + 1}.' : '•', style: base)),
                    Expanded(child: Text.rich(TextSpan(style: base, children: inlineSpans(items[k], context)))),
                  ]),
                ),
            ],
          ));
      }
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children);
  }
}

/// Everything written about a problem: mistakes, approach, complexity, insights, pitfalls, code, quick notes.
class NoteView extends StatelessWidget {
  const NoteView(this.problem, {super.key, this.collapseCode = false});
  final Map<String, dynamic> problem;
  final bool collapseCode;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final note = Map<String, dynamic>.from((problem['note'] as Map?) ?? const {});
    String? field(String k) {
      final v = note[k];
      return v is String && v.trim().isNotEmpty ? v : null;
    }

    final quick = (problem['notes'] as String?)?.trim();
    final mistakes = ((problem['mistakes'] as List?) ?? const []).cast<String>();
    final heading = Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: scheme.onSurface);
    final sections = <Widget>[];
    void section(String title, Widget body, {IconData? icon, Color? iconColor}) {
      sections.add(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          if (icon != null) ...[Icon(icon, size: 17, color: iconColor), const SizedBox(width: 6)],
          Text(title, style: heading),
        ]),
        const SizedBox(height: 6),
        body,
      ]));
    }

    if (mistakes.isNotEmpty) {
      sections.add(Wrap(spacing: 6, runSpacing: 6, children: [for (final m in mistakes) Pill(m, color: difficultyColor('HARD', Theme.of(context).brightness))]));
    }
    if (field('approach') case final a?) section('Approach', Markdown(a));
    final time = field('timeComplexity');
    final space = field('spaceComplexity');
    if (time != null || space != null) {
      Widget box(String label, String value, String? sub) => Expanded(
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: scheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(12)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
                Text(value, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w700)),
                if (sub != null) Text(sub, style: TextStyle(fontSize: 12.5, color: scheme.onSurfaceVariant)),
              ]),
            ),
          );
      sections.add(Row(children: [
        if (time != null) box('Time', time, field('timeNote')),
        if (time != null && space != null) const SizedBox(width: 10),
        if (space != null) box('Space', space, field('spaceNote')),
      ]));
    }
    if (field('insights') case final s?) section('Key insights', Markdown(s), icon: Icons.lightbulb_outline_rounded, iconColor: difficultyColor('MEDIUM', Theme.of(context).brightness));
    if (field('pitfalls') case final s?) {
      sections.add(Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: difficultyColor('MEDIUM', Theme.of(context).brightness).withValues(alpha: 0.08),
          border: Border.all(color: difficultyColor('MEDIUM', Theme.of(context).brightness).withValues(alpha: 0.3)),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [Icon(Icons.warning_amber_rounded, size: 17, color: difficultyColor('MEDIUM', Theme.of(context).brightness)), const SizedBox(width: 6), Text('Pitfalls', style: heading)]),
          const SizedBox(height: 6),
          Markdown(s),
        ]),
      ));
    }
    if (field('code') case final code?) {
      final lang = field('codeLanguage');
      final title = lang == null ? 'Code' : 'Code · $lang';
      if (collapseCode) {
        sections.add(Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            childrenPadding: EdgeInsets.zero,
            title: Text(title, style: heading),
            children: [CodeBlock(code)],
          ),
        ));
      } else {
        section(title, CodeBlock(code));
      }
    }
    if (quick != null && quick.isNotEmpty) section('Quick notes', Markdown(quick));
    if (sections.isEmpty) {
      return Text('No notes for this one yet. Add them on the website after you revise.', style: TextStyle(color: scheme.onSurfaceVariant));
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [for (var i = 0; i < sections.length; i++) ...[if (i > 0) const SizedBox(height: 18), sections[i]]],
    );
  }
}

/// The last 16 weeks of activity as a grid (columns are weeks).
class Heatmap extends StatelessWidget {
  const Heatmap(this.days, {super.key});
  final List<Map<String, dynamic>> days;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final levels = dark
        ? const [Color(0xFF24242C), Color(0xFF33295E), Color(0xFF4B3A99), Color(0xFF6D52D6), Color(0xFFA78BFA)]
        : const [Color(0xFFECECF1), Color(0xFFE7DEFF), Color(0xFFCBBEFF), Color(0xFFA78BFA), Color(0xFF7655E9)];
    int level(int n) => n <= 0 ? 0 : n == 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4;
    // The server sends whole weeks starting on Monday, with this week partly filled, so cut at a week boundary.
    final firstWeek = days.isEmpty ? 0 : ((days.length - 1) ~/ 7 - 15).clamp(0, days.length);
    final recent = days.sublist(firstWeek * 7);
    final weeks = <List<Map<String, dynamic>>>[];
    for (var i = 0; i < recent.length; i += 7) {
      weeks.add(recent.sublist(i, i + 7 > recent.length ? recent.length : i + 7));
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final w in weeks)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 1.5),
              child: Column(children: [
                for (final d in w)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 1.5),
                    child: AspectRatio(
                      aspectRatio: 1,
                      child: Container(decoration: BoxDecoration(color: levels[level((d['count'] as num?)?.toInt() ?? 0)], borderRadius: BorderRadius.circular(3))),
                    ),
                  ),
              ]),
            ),
          ),
      ],
    );
  }
}

/// A rounded panel used across screens.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Material(
      color: color ?? (dark ? const Color(0xFF18181E) : Colors.white),
      borderRadius: BorderRadius.circular(18),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: dark ? const Color(0xFF2A2A34) : const Color(0xFFECECF1)),
          ),
          padding: padding,
          child: child,
        ),
      ),
    );
  }
}

/// Big page title with an optional small line above it.
class ScreenTitle extends StatelessWidget {
  const ScreenTitle(this.title, {super.key, this.subtitle, this.trailing});
  final String title;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (subtitle != null)
              Text(subtitle!.toUpperCase(), style: TextStyle(fontSize: 11.5, letterSpacing: 0.8, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant)),
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          ]),
        ),
        if (trailing != null) trailing!,
      ]),
    );
  }
}


/// Plain-text version of a problem's notes, for Android's share menu.
String noteAsText(Map<String, dynamic> item) {
  final problem = Map<String, dynamic>.from((item['problem'] as Map?) ?? const {});
  final note = Map<String, dynamic>.from((item['note'] as Map?) ?? const {});
  String? f(String k) {
    final v = note[k];
    return v is String && v.trim().isNotEmpty ? v.trim() : null;
  }

  final out = StringBuffer(problemTitle(problem));
  final diff = difficultyLabel(problem['difficulty'] as String?);
  if (diff.isNotEmpty) out.write(' ($diff)');
  out.writeln();
  if (problem['url'] is String) out.writeln(problem['url']);
  final patterns = ((item['patterns'] as List?) ?? const []).cast<String>();
  if (patterns.isNotEmpty) out.write('\nPatterns: ${patterns.join(', ')}\n');
  void section(String title, String? body) {
    if (body != null) out.write('\n$title:\n$body\n');
  }

  section('Approach', f('approach'));
  final time = f('timeComplexity'), space = f('spaceComplexity');
  if (time != null || space != null) {
    out.write('\n${[if (time != null) 'Time: $time', if (space != null) 'Space: $space'].join(' · ')}\n');
  }
  section('Key insights', f('insights'));
  section('Pitfalls', f('pitfalls'));
  final mistakes = ((item['mistakes'] as List?) ?? const []).cast<String>();
  if (mistakes.isNotEmpty) out.write('\nMistakes I made: ${mistakes.join(', ')}\n');
  section(f('codeLanguage') == null ? 'Code' : 'Code (${f('codeLanguage')})', f('code'));
  final quick = (item['notes'] as String?)?.trim();
  section('Notes', quick == null || quick.isEmpty ? null : quick);
  out.write('\nShared from CodeAtlas');
  return out.toString();
}

Future<void> shareNote(Map<String, dynamic> item) async {
  final problem = Map<String, dynamic>.from((item['problem'] as Map?) ?? const {});
  await SharePlus.instance.share(ShareParams(text: noteAsText(item), subject: problemTitle(problem)));
}
