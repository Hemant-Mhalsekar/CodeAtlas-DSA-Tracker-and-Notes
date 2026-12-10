import 'package:material_ui/material_ui.dart';

/// Local calendar date as YYYY-MM-DD (the website plans by the user's local day too).
String dayKey(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String today() => dayKey(DateTime.now());

DateTime parseDay(String s) {
  final p = s.split('-').map(int.parse).toList();
  return DateTime(p[0], p[1], p[2]);
}

String addDays(String day, int n) {
  final d = parseDay(day);
  return dayKey(DateTime(d.year, d.month, d.day + n));
}

int daysBetween(String a, String b) => parseDay(b).difference(parseDay(a)).inHours ~/ 24;

const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _weekdaysLong = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _monthsLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

String weekdayShort(String day) => _weekdays[parseDay(day).weekday - 1];
String longDate(DateTime d) => '${_weekdaysLong[d.weekday - 1]}, ${_monthsLong[d.month - 1]} ${d.day}';
String shortDate(String day) {
  final d = parseDay(day);
  return '${_weekdays[d.weekday - 1]} ${_months[d.month - 1]} ${d.day}';
}

/// "today", "yesterday", "3 days ago" for an ISO timestamp.
String relativeDay(String? iso) {
  if (iso == null) return '';
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return '';
  final diff = DateTime.now().difference(DateTime(d.year, d.month, d.day)).inHours ~/ 24;
  if (diff <= 0) return 'today';
  if (diff == 1) return 'yesterday';
  if (diff < 30) return '$diff days ago';
  return '${_months[d.month - 1]} ${d.day}';
}

String greeting([DateTime? now]) {
  final h = (now ?? DateTime.now()).hour;
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/// When a rating brings the problem back, e.g. "tomorrow", "7 days", "2 mo".
String whenLabel(int days) => days <= 1 ? 'tomorrow' : days < 30 ? '$days days' : '${(days / 30).round()} mo';

// ---- Colours shared with the website ----

const brand = Color(0xFF5B3FD0);
const brandLight = Color(0xFF8B6CF6);

Color difficultyColor(String? d, Brightness b) {
  final dark = b == Brightness.dark;
  return switch (d) {
    'EASY' => dark ? const Color(0xFF3ECF8E) : const Color(0xFF0F7B4A),
    'MEDIUM' => dark ? const Color(0xFFF0A440) : const Color(0xFFB25E00),
    'HARD' => dark ? const Color(0xFFFF6B6B) : const Color(0xFFC2362F),
    _ => Colors.grey,
  };
}

String difficultyLabel(String? d) => switch (d) { 'EASY' => 'Easy', 'MEDIUM' => 'Medium', 'HARD' => 'Hard', _ => '' };

/// "1. Two Sum" from a problem map.
String problemTitle(Map<String, dynamic> p) {
  final id = p['frontendId'];
  return id == null ? '${p['title']}' : '$id. ${p['title']}';
}

/// [difficultyColor] for the current theme.
Color difficultyColorOf(BuildContext context, String? d) => difficultyColor(d, Theme.of(context).brightness);

const statusLabels = {'SOLVED': 'Solved', 'NEED_REVISION': 'Needs revision', 'HARD_CONCEPT': 'Hard concept'};

const mistakePresets = [
  'Off-by-one',
  'Missed edge case',
  'TLE',
  'Wrong data structure',
  'Integer overflow',
  'Misread the problem',
  'Forgot base case',
  'Logic bug',
];

const commonPatterns = [
  'Arrays & Hashing',
  'Two Pointers',
  'Sliding Window',
  'Stack',
  'Binary Search',
  'Linked List',
  'Trees',
  'Tries',
  'Heap / Priority Queue',
  'Backtracking',
  'Graphs',
  'Advanced Graphs',
  '1-D Dynamic Programming',
  '2-D Dynamic Programming',
  'Greedy',
  'Intervals',
  'Math & Geometry',
  'Bit Manipulation',
];

const commonComplexities = ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'O(n^2)', 'O(n^3)', 'O(2^n)', 'O(n!)', 'O(n·m)', 'O(V + E)'];

/// "Two Sum" → "two-sum", the form LeetCode uses in its links.
String slugify(String s) => s.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');

/// What to send as `leetcode` when logging: a link, a number or a name.
String leetcodeInput(String raw) {
  final t = raw.trim();
  if (t.contains('leetcode.') || RegExp(r'^#?\d+$').hasMatch(t)) return t;
  return slugify(t);
}

/// "O(N^2)" and "o(n²)" count as the same answer.
String normalizeComplexity(String s) =>
    s.toLowerCase().replaceAll(' ', '').replaceAll('²', '^2').replaceAll('³', '^3').replaceAll('*', '·').replaceAll('x', '·');

/// Skill-map topic ids (server/src/data/topics.ts) → names, for topic challenges.
const topicNames = {
  'arrays-hashing': 'Arrays & Hashing',
  'two-pointers': 'Two Pointers',
  'stack': 'Stack',
  'binary-search': 'Binary Search',
  'sliding-window': 'Sliding Window',
  'linked-list': 'Linked List',
  'trees': 'Trees',
  'tries': 'Tries',
  'heap': 'Heap / Priority Queue',
  'backtracking': 'Backtracking',
  'intervals': 'Intervals',
  'greedy': 'Greedy',
  'graphs': 'Graphs',
  'advanced-graphs': 'Advanced Graphs',
  'dp-1d': '1-D Dynamic Programming',
  'dp-2d': '2-D Dynamic Programming',
  'bit-manipulation': 'Bit Manipulation',
  'math-geometry': 'Math & Geometry',
};
