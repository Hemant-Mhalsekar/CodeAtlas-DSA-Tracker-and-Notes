import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:codeatlas/api.dart';
import 'package:codeatlas/dictate_notes.dart';
import 'package:codeatlas/transcript.dart';
import 'package:codeatlas/util.dart';
import 'package:codeatlas/widgets.dart';

void main() {
  group('voice transcript', () {
    test('keeps earlier words when Android starts a new phrase after a pause', () {
      final t = TranscriptBuilder();
      for (final p in ['so I', 'so I walk the', 'so I walk the array']) {
        t.add(p, isFinal: false);
      }
      // After a pause the next result has only the new words.
      for (final p in ['and check', 'and check the map']) {
        t.add(p, isFinal: false);
      }
      expect(t.text, 'so I walk the array and check the map');
      t.add('and check the map', isFinal: true);
      t.endSession();
      expect(t.text, 'so I walk the array and check the map');
    });

    test('a final result that repeats the whole session replaces it, not doubles it', () {
      final t = TranscriptBuilder();
      t.add('use two', isFinal: false);
      t.add('use two pointers', isFinal: false);
      t.add('from both ends', isFinal: false);
      t.add('use two pointers from both ends', isFinal: true);
      t.endSession();
      expect(t.text, 'use two pointers from both ends');
    });

    test('a new listening session keeps what was said and skips late repeats', () {
      final t = TranscriptBuilder();
      t.add('hash map', isFinal: false);
      t.add('hash map lookup', isFinal: true);
      t.endSession();
      t.add('hash map lookup', isFinal: true);
      t.add('o of n time', isFinal: false);
      t.endSession();
      expect(t.text, 'hash map lookup o of n time');
    });

    test('corrections to later words stay in the same phrase', () {
      final t = TranscriptBuilder();
      t.add('I want', isFinal: false);
      t.add("I won't to", isFinal: false);
      t.add('I want to sort', isFinal: false);
      expect(t.text, 'I want to sort');
    });
  });

  group('notes from speech', () {
    test('fills empty fields and adds below existing text', () {
      expect(mergeNoteField(null, ' Use a HashMap '), 'Use a HashMap');
      expect(mergeNoteField('Brute force first.', 'Use a HashMap'), 'Brute force first.\n\nUse a HashMap');
      expect(mergeNoteField('Use a HashMap', 'Use a HashMap'), 'Use a HashMap');
      expect(mergeNoteField('O(n log n)', 'O(n)', short: true), 'O(n log n)');
      expect(mergeNoteField('', 'O(n)', short: true), 'O(n)');
    });
  });

  group('dates', () {
    test('addDays crosses months and years', () {
      expect(addDays('2026-01-31', 1), '2026-02-01');
      expect(addDays('2026-12-31', 1), '2027-01-01');
      expect(addDays('2026-03-01', -1), '2026-02-28');
    });

    test('daysBetween counts calendar days', () {
      expect(daysBetween('2026-12-01', '2026-12-09'), 8);
      expect(daysBetween('2026-12-09', '2026-12-09'), 0);
    });

    test('weekdayShort', () {
      expect(weekdayShort('2026-12-07'), 'Mon');
    });

    test('whenLabel', () {
      expect(whenLabel(1), 'tomorrow');
      expect(whenLabel(4), '4 days');
      expect(whenLabel(60), '2 mo');
    });
  });

  test('problemTitle adds the number when there is one', () {
    expect(problemTitle({'frontendId': '1', 'title': 'Two Sum'}), '1. Two Sum');
    expect(problemTitle({'title': 'Custom'}), 'Custom');
  });

  group('parseMarkdown', () {
    test('splits paragraphs, lists and code', () {
      final blocks = parseMarkdown('Use a hash map.\n\n- one\n- two\n\n1. first\n2. second\n\n```java\nint x = 1;\n```');
      expect(blocks.length, 4);
      expect((blocks[0] as MdParagraph).text, 'Use a hash map.');
      expect((blocks[1] as MdList).items, ['one', 'two']);
      expect((blocks[1] as MdList).ordered, false);
      expect((blocks[2] as MdList).ordered, true);
      expect((blocks[3] as MdCode).code, 'int x = 1;');
    });
  });

  group('highlightCode', () {
    String joined(List<TextSpan> spans) => spans.map((s) => s.text ?? '').join();

    test('keeps every character', () {
      const code = 'for (int i = 0; i < n; i++) { // loop\n  sum += "a".length();\n}';
      expect(joined(highlightCode(code)), code);
    });

    test('colours keywords differently from names', () {
      final spans = highlightCode('return total;');
      final kw = spans.firstWhere((s) => s.text == 'return');
      final name = spans.firstWhere((s) => s.text == 'total');
      expect(kw.style?.color, isNot(name.style?.color));
    });
  });

  group('logging and quizzes', () {
    test('leetcodeInput turns names into slugs and keeps links and numbers', () {
      expect(leetcodeInput('  Two Sum '), 'two-sum');
      expect(leetcodeInput('Best Time to Buy and Sell Stock II'), 'best-time-to-buy-and-sell-stock-ii');
      expect(leetcodeInput('146'), '146');
      expect(leetcodeInput('#146'), '#146');
      expect(leetcodeInput('https://leetcode.com/problems/lru-cache/'), 'https://leetcode.com/problems/lru-cache/');
    });

    test('normalizeComplexity treats common spellings as equal', () {
      expect(normalizeComplexity('O(N^2)'), normalizeComplexity('o(n²)'));
      expect(normalizeComplexity('O(n log n)'), normalizeComplexity('O(nlogn)'));
      expect(normalizeComplexity('O(n)'), isNot(normalizeComplexity('O(1)')));
    });
  });

  test('noteAsText includes the useful parts of a note', () {
    final text = noteAsText({
      'problem': {'frontendId': '1', 'title': 'Two Sum', 'difficulty': 'EASY', 'url': 'https://leetcode.com/problems/two-sum/'},
      'patterns': ['Arrays & Hashing'],
      'mistakes': ['Off-by-one'],
      'notes': 'quick one',
      'note': {'approach': 'Hash map of value to index', 'timeComplexity': 'O(n)', 'spaceComplexity': 'O(n)'},
    });
    expect(text, startsWith('1. Two Sum (Easy)'));
    expect(text, contains('Approach:\nHash map of value to index'));
    expect(text, contains('Time: O(n) · Space: O(n)'));
    expect(text, contains('Mistakes I made: Off-by-one'));
    expect(text, contains('Notes:\nquick one'));
  });

  group('updates', () {
    test('isNewerVersion compares numerically', () {
      expect(isNewerVersion('1.10.0', '1.2.0'), isTrue);
      expect(isNewerVersion('1.2.0', '1.2.0'), isFalse);
      expect(isNewerVersion('1.2', '1.1.9'), isTrue);
    });

    test('latestAppRelease picks the newest app release with an APK', () {
      Map<String, dynamic> rel(String tag, {bool apk = true, bool pre = false}) => {
            'tag_name': tag,
            'prerelease': pre,
            'html_url': 'https://github.com/x/releases/tag/$tag',
            'assets': [if (apk) {'name': 'codeatlas.apk', 'browser_download_url': 'https://dl/$tag'}],
          };
      final latest = latestAppRelease([rel('extension-v0.5.0'), rel('app-v1.2.0'), rel('app-v1.10.0'), rel('app-v1.11.0', apk: false), rel('app-v2.0.0', pre: true)]);
      expect(latest?['version'], '1.10.0');
      expect(latest?['downloadUrl'], 'https://dl/app-v1.10.0');
      expect(latestAppRelease([rel('extension-v0.5.0')]), isNull);
    });
  });
}

