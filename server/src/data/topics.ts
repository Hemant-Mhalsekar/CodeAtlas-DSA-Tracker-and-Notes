/**
 * The skill map. Topics and their order follow the NeetCode roadmap
 * (https://neetcode.io/roadmap); problem lists, patterns and video IDs come from the
 * open-source neetcode-gh/leetcode repository (src/data/neetcode.json).
 */
export interface Topic {
  id: string;
  /** Pattern name as used in neetcode.json */
  pattern: string;
  name: string;
  track: string;
  prereqs: string[];
  description: string;
  /** LeetCode tags that count towards this topic for problems outside the NeetCode list. */
  tags: string[];
  /** LeetCode problem-list topic slugs for "practice more" links. */
  leetcodeTopics: string[];
}

export const TOPICS: Topic[] = [
  { id: "arrays-hashing", pattern: "Arrays & Hashing", name: "Arrays & Hashing", track: "Foundations", prereqs: [],
    description: "Use hash maps and sets to turn repeated scans into O(1) lookups: counting, grouping, and remembering what you've seen.",
    tags: ["Array", "Hash Table", "String", "Counting", "Prefix Sum"], leetcodeTopics: ["array", "hash-table"] },
  { id: "two-pointers", pattern: "Two Pointers", name: "Two Pointers", track: "Foundations", prereqs: ["arrays-hashing"],
    description: "Move two indices towards each other or in step to cut nested loops down to one pass, usually on sorted data.",
    tags: ["Two Pointers"], leetcodeTopics: ["two-pointers"] },
  { id: "stack", pattern: "Stack", name: "Stack", track: "Foundations", prereqs: ["arrays-hashing"],
    description: "Last-in, first-out structures for matching brackets, evaluating expressions and monotonic 'next greater' problems.",
    tags: ["Stack", "Monotonic Stack"], leetcodeTopics: ["stack", "monotonic-stack"] },
  { id: "binary-search", pattern: "Binary Search", name: "Binary Search", track: "Linear patterns", prereqs: ["two-pointers"],
    description: "Halve the search space each step, on sorted arrays or on the answer itself (minimum speed, maximum capacity…).",
    tags: ["Binary Search"], leetcodeTopics: ["binary-search"] },
  { id: "sliding-window", pattern: "Sliding Window", name: "Sliding Window", track: "Linear patterns", prereqs: ["two-pointers"],
    description: "Keep a growing and shrinking window over a contiguous range to turn O(n²) scans into a single pass.",
    tags: ["Sliding Window"], leetcodeTopics: ["sliding-window"] },
  { id: "linked-list", pattern: "Linked List", name: "Linked List", track: "Linear patterns", prereqs: ["two-pointers"],
    description: "Pointer manipulation: reversing, merging, fast/slow pointers for cycles and middles, dummy heads.",
    tags: ["Linked List"], leetcodeTopics: ["linked-list"] },
  { id: "trees", pattern: "Trees", name: "Trees", track: "Trees & search", prereqs: ["binary-search", "linked-list"],
    description: "Recursive thinking on binary trees and BSTs: traversals, depth, paths, and level-order with a queue.",
    tags: ["Tree", "Binary Tree", "Binary Search Tree"], leetcodeTopics: ["tree", "binary-tree"] },
  { id: "tries", pattern: "Tries", name: "Tries", track: "Trees & search", prereqs: ["trees"],
    description: "Prefix trees for fast word lookups, autocomplete and word-search problems.",
    tags: ["Trie"], leetcodeTopics: ["trie"] },
  { id: "heap", pattern: "Heap / Priority Queue", name: "Heap / Priority Queue", track: "Trees & search", prereqs: ["trees"],
    description: "Always know the smallest or largest item: top-k, merging sorted lists, scheduling and running medians.",
    tags: ["Heap (Priority Queue)"], leetcodeTopics: ["heap-priority-queue"] },
  { id: "backtracking", pattern: "Backtracking", name: "Backtracking", track: "Trees & search", prereqs: ["trees"],
    description: "Explore choices recursively and undo them: subsets, permutations, combinations and board searches.",
    tags: ["Backtracking", "Recursion"], leetcodeTopics: ["backtracking"] },
  { id: "intervals", pattern: "Intervals", name: "Intervals", track: "Greedy & intervals", prereqs: ["heap"],
    description: "Sort by start or end, then merge, insert or count overlaps.",
    tags: [], leetcodeTopics: ["line-sweep"] },
  { id: "greedy", pattern: "Greedy", name: "Greedy", track: "Greedy & intervals", prereqs: ["heap"],
    description: "Make the locally best choice and prove it never hurts: jumps, gas stations, partitions.",
    tags: ["Greedy"], leetcodeTopics: ["greedy"] },
  { id: "graphs", pattern: "Graphs", name: "Graphs", track: "Graphs", prereqs: ["backtracking"],
    description: "BFS and DFS on grids and adjacency lists, connected components, cycle detection and topological order.",
    tags: ["Graph", "Depth-First Search", "Breadth-First Search", "Union Find", "Topological Sort", "Matrix"], leetcodeTopics: ["graph", "breadth-first-search", "depth-first-search"] },
  { id: "advanced-graphs", pattern: "Advanced Graphs", name: "Advanced Graphs", track: "Graphs", prereqs: ["graphs", "heap"],
    description: "Weighted graphs: Dijkstra, Prim/Kruskal minimum spanning trees, Bellman-Ford.",
    tags: ["Shortest Path", "Minimum Spanning Tree"], leetcodeTopics: ["shortest-path", "minimum-spanning-tree"] },
  { id: "dp-1d", pattern: "1-D Dynamic Programming", name: "1-D Dynamic Programming", track: "Dynamic programming", prereqs: ["backtracking"],
    description: "Break a problem into overlapping subproblems along one dimension: climbing stairs, house robber, LIS.",
    tags: ["Dynamic Programming", "Memoization"], leetcodeTopics: ["dynamic-programming"] },
  { id: "dp-2d", pattern: "2-D Dynamic Programming", name: "2-D Dynamic Programming", track: "Dynamic programming", prereqs: ["dp-1d", "graphs"],
    description: "Tables over two indices: grid paths, edit distance, longest common subsequence, knapsack.",
    tags: [], leetcodeTopics: ["dynamic-programming"] },
  { id: "bit-manipulation", pattern: "Bit Manipulation", name: "Bit Manipulation", track: "Dynamic programming", prereqs: ["dp-1d"],
    description: "XOR tricks, masks and counting bits.",
    tags: ["Bit Manipulation"], leetcodeTopics: ["bit-manipulation"] },
  { id: "math-geometry", pattern: "Math & Geometry", name: "Math & Geometry", track: "Graphs", prereqs: ["graphs"],
    description: "Matrix rotation and spirals, number theory and simulation.",
    tags: ["Math", "Geometry"], leetcodeTopics: ["math", "geometry"] },
];

export const TOPIC_BY_PATTERN = new Map(TOPICS.map((t) => [t.pattern, t]));
export const TOPIC_BY_ID = new Map(TOPICS.map((t) => [t.id, t]));

export const SHEETS = [
  { id: "blind-75", name: "Blind 75", description: "The classic list of 75 interview problems covering every core pattern.", flag: "blind75" as const },
  { id: "neetcode-150", name: "NeetCode 150", description: "Blind 75 plus 75 more, with balanced Easy, Medium and Hard coverage, ordered by the NeetCode roadmap.", flag: "nc150" as const },
];
