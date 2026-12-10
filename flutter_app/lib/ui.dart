import 'dart:ui' show FontFeature;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Colours of the redesign (calm, minimal), for light and dark.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors({
    required this.bg,
    required this.surface,
    required this.sunken,
    required this.line,
    required this.ink,
    required this.ink2,
    required this.muted,
    required this.faint,
    required this.accent,
    required this.accentSoft,
    required this.accentInk,
    required this.hero,
    required this.onHero,
    required this.heroMuted,
    required this.heroButton,
    required this.easy,
    required this.medium,
    required this.hard,
    required this.warnBg,
    required this.warnInk,
    required this.goodBg,
    required this.goodInk,
    required this.badBg,
    required this.badInk,
  });

  /// Page background, cards, sunken fills (inputs, segmented tracks) and hairlines.
  final Color bg, surface, sunken, line;

  /// Text: main, secondary, labels, placeholders/disabled.
  final Color ink, ink2, muted, faint;

  /// The one accent, a soft tint of it, and text on the tint.
  final Color accent, accentSoft, accentInk;

  /// The "Next up" style card (dark on light, deep violet on dark).
  final Color hero, onHero, heroMuted, heroButton;

  final Color easy, medium, hard;
  final Color warnBg, warnInk, goodBg, goodInk, badBg, badInk;

  static const light = AppColors(
    bg: Color(0xFFF7F7F5),
    surface: Color(0xFFFFFFFF),
    sunken: Color(0xFFECECE8),
    line: Color(0xFFEBEBE8),
    ink: Color(0xFF17171A),
    ink2: Color(0xFF52525B),
    muted: Color(0xFF6E6E78),
    faint: Color(0xFFA1A1AA),
    accent: Color(0xFF5B3FD0),
    accentSoft: Color(0xFFEFEBFF),
    accentInk: Color(0xFF4A31B3),
    hero: Color(0xFF17171A),
    onHero: Color(0xFFFFFFFF),
    heroMuted: Color(0xFFB9B4CF),
    heroButton: Color(0xFF2C2C33),
    easy: Color(0xFF0F7B4A),
    medium: Color(0xFFB25E00),
    hard: Color(0xFFC2362F),
    warnBg: Color(0xFFFFF6EA),
    warnInk: Color(0xFF5C3A10),
    goodBg: Color(0xFFEAF6EF),
    goodInk: Color(0xFF0B5C37),
    badBg: Color(0xFFFCEDEC),
    badInk: Color(0xFF8F2620),
  );

  static const dark = AppColors(
    bg: Color(0xFF0E0E11),
    surface: Color(0xFF18181C),
    sunken: Color(0xFF232329),
    line: Color(0xFF27272E),
    ink: Color(0xFFF4F4F5),
    ink2: Color(0xFFC4C4CC),
    muted: Color(0xFF9A9AA5),
    faint: Color(0xFF6A6A75),
    accent: Color(0xFF8B73F2),
    accentSoft: Color(0xFF26203F),
    accentInk: Color(0xFFC6B8FF),
    hero: Color(0xFF2A2350),
    onHero: Color(0xFFFFFFFF),
    heroMuted: Color(0xFFBDB3EA),
    heroButton: Color(0xFF3A3268),
    easy: Color(0xFF3ECF8E),
    medium: Color(0xFFF0A440),
    hard: Color(0xFFFF6B6B),
    warnBg: Color(0xFF2B2114),
    warnInk: Color(0xFFF3D3A6),
    goodBg: Color(0xFF13281D),
    goodInk: Color(0xFFA8E8C4),
    badBg: Color(0xFF2E1615),
    badInk: Color(0xFFFFB4AE),
  );

  Color difficulty(String? d) => switch (d) { 'EASY' => easy, 'MEDIUM' => medium, 'HARD' => hard, _ => faint };

  @override
  AppColors copyWith() => this;

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) => t < 0.5 || other is! AppColors ? this : other;
}

extension AppColorsX on BuildContext {
  AppColors get c => Theme.of(this).extension<AppColors>() ?? AppColors.light;
}

const mono = 'JetBrainsMono';

/// Smooth, quick page transition: a short fade with a small upward slide.
class FadeSlidePageTransitions extends PageTransitionsBuilder {
  const FadeSlidePageTransitions();

  @override
  Widget buildTransitions<T>(PageRoute<T> route, BuildContext context, Animation<double> animation, Animation<double> secondaryAnimation, Widget child) {
    final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(position: Tween(begin: const Offset(0, 0.03), end: Offset.zero).animate(curved), child: child),
    );
  }
}

ThemeData buildAppTheme(Brightness brightness) {
  final c = brightness == Brightness.dark ? AppColors.dark : AppColors.light;
  final scheme = ColorScheme.fromSeed(seedColor: c.accent, brightness: brightness).copyWith(
    primary: c.accent,
    onPrimary: Colors.white,
    primaryContainer: c.accentSoft,
    onPrimaryContainer: c.accentInk,
    surface: c.bg,
    onSurface: c.ink,
    onSurfaceVariant: c.muted,
    outline: c.faint,
    outlineVariant: c.line,
    surfaceContainerHighest: c.sunken,
    error: c.hard,
  );
  OutlineInputBorder border(Color color, [double w = 1]) => OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: color, width: w));
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    fontFamily: 'Inter',
    colorScheme: scheme,
    scaffoldBackgroundColor: c.bg,
    extensions: [c],
    splashFactory: InkSparkle.splashFactory,
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: FadeSlidePageTransitions(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    }),
    textTheme: Typography.material2021().black.apply(fontFamily: 'Inter', bodyColor: c.ink, displayColor: c.ink),
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      foregroundColor: c.ink,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: 'Inter', fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -0.3, color: c.ink),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: c.ink,
        foregroundColor: c.bg,
        minimumSize: const Size(64, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontFamily: 'Inter', fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: c.ink,
        backgroundColor: c.surface,
        minimumSize: const Size(64, 48),
        side: BorderSide(color: c.line),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontFamily: 'Inter', fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: c.accent, textStyle: const TextStyle(fontFamily: 'Inter', fontWeight: FontWeight.w600))),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        backgroundColor: c.sunken,
        foregroundColor: c.ink2,
        selectedBackgroundColor: c.surface,
        selectedForegroundColor: c.ink,
        side: BorderSide(color: c.sunken),
        textStyle: const TextStyle(fontFamily: 'Inter', fontSize: 13, fontWeight: FontWeight.w600),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: c.surface,
      selectedColor: c.ink,
      side: BorderSide(color: c.line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(17)),
      labelStyle: TextStyle(fontFamily: 'Inter', fontSize: 13, fontWeight: FontWeight.w600, color: c.ink),
      secondaryLabelStyle: TextStyle(fontFamily: 'Inter', fontSize: 13, fontWeight: FontWeight.w600, color: c.bg),
      checkmarkColor: c.bg,
    ),
    switchTheme: SwitchThemeData(
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.accent : c.sunken),
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? Colors.white : c.faint),
      trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
    ),
    listTileTheme: ListTileThemeData(iconColor: c.ink2, textColor: c.ink),
    tabBarTheme: TabBarThemeData(labelColor: c.ink, unselectedLabelColor: c.muted, indicatorColor: c.ink, dividerColor: c.line, labelStyle: const TextStyle(fontFamily: 'Inter', fontWeight: FontWeight.w600)),
    dividerTheme: DividerThemeData(color: c.line, space: 1, thickness: 1),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface,
      hintStyle: TextStyle(color: c.faint),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: border(c.line),
      enabledBorder: border(c.line),
      focusedBorder: border(c.accent, 2),
    ),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: c.surface, surfaceTintColor: Colors.transparent, showDragHandle: true, dragHandleColor: c.faint),
    dialogTheme: DialogThemeData(backgroundColor: c.surface, surfaceTintColor: Colors.transparent),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: c.ink, contentTextStyle: TextStyle(color: c.bg, fontFamily: 'Inter')),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.accent, linearTrackColor: c.sunken),
  );
}

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

/// Shrinks slightly while pressed. Wraps anything tappable.
class Pressable extends StatefulWidget {
  const Pressable({super.key, required this.child, this.onTap, this.onLongPress, this.scale = 0.97, this.haptic = false});
  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final double scale;
  final bool haptic;

  @override
  State<Pressable> createState() => _PressableState();
}

class _PressableState extends State<Pressable> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v && mounted) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    final enabled = widget.onTap != null || widget.onLongPress != null;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: enabled ? (_) => _set(true) : null,
      onTapUp: enabled ? (_) => _set(false) : null,
      onTapCancel: enabled ? () => _set(false) : null,
      onTap: widget.onTap == null
          ? null
          : () {
              if (widget.haptic) HapticFeedback.selectionClick();
              widget.onTap!();
            },
      onLongPress: widget.onLongPress,
      child: AnimatedScale(
        scale: _down ? widget.scale : 1,
        duration: const Duration(milliseconds: 110),
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}

/// White card with a hairline border; tappable when [onTap] is given.
class Surface extends StatelessWidget {
  const Surface({super.key, required this.child, this.padding = const EdgeInsets.all(16), this.onTap, this.color, this.radius = 16, this.border = true});
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final double radius;
  final bool border;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final box = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? c.surface,
        borderRadius: BorderRadius.circular(radius),
        border: border ? Border.all(color: c.line) : null,
      ),
      child: child,
    );
    return onTap == null ? box : Pressable(onTap: onTap, child: box);
  }
}

/// Small grey uppercase heading above a group.
class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(2, 0, 2, 8),
      child: Row(children: [
        Expanded(
          child: Text(text.toUpperCase(), style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, letterSpacing: 0.6, color: context.c.muted)),
        ),
        if (trailing != null) trailing!,
      ]),
    );
  }
}

/// A coloured dot, optionally with the difficulty word.
class DiffDot extends StatelessWidget {
  const DiffDot(this.difficulty, {super.key, this.label = true, this.size = 7});
  final String? difficulty;
  final bool label;
  final double size;

  @override
  Widget build(BuildContext context) {
    final color = context.c.difficulty(difficulty);
    final dot = Container(width: size, height: size, decoration: BoxDecoration(color: color, shape: BoxShape.circle));
    if (!label) return dot;
    final text = switch (difficulty) { 'EASY' => 'Easy', 'MEDIUM' => 'Medium', 'HARD' => 'Hard', _ => '' };
    return Row(mainAxisSize: MainAxisSize.min, children: [
      dot,
      const SizedBox(width: 6),
      Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
    ]);
  }
}

/// Round 40px icon button with a hairline (back, share, favourite…).
class CircleButton extends StatelessWidget {
  const CircleButton({super.key, required this.icon, required this.onTap, required this.tooltip, this.color, this.badge = false});
  final IconData icon;
  final VoidCallback? onTap;
  final String tooltip;
  final Color? color;
  final bool badge;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Tooltip(
      message: tooltip,
      child: Pressable(
        onTap: onTap,
        scale: 0.92,
        child: Semantics(
          button: true,
          label: tooltip,
          child: Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: c.surface, shape: BoxShape.circle, border: Border.all(color: c.line)),
            child: Stack(alignment: Alignment.center, children: [
              Icon(icon, size: 19, color: color ?? c.ink),
              if (badge) Positioned(top: 7, right: 7, child: Container(width: 8, height: 8, decoration: BoxDecoration(color: c.accent, shape: BoxShape.circle))),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The header of a pushed screen: back button, title, actions.
class BackHeader extends StatelessWidget {
  const BackHeader({super.key, this.title, this.actions = const [], this.icon = Icons.arrow_back_rounded, this.onBack});
  final String? title;
  final List<Widget> actions;
  final IconData icon;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      child: Row(children: [
        CircleButton(icon: icon, tooltip: icon == Icons.close_rounded ? 'Close' : 'Back', onTap: onBack ?? () => Navigator.of(context).maybePop()),
        const SizedBox(width: 12),
        Expanded(
          child: title == null
              ? const SizedBox()
              : Text(title!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -0.3)),
        ),
        for (final a in actions) ...[const SizedBox(width: 8), a],
      ]),
    );
  }
}

enum ButtonKind { primary, accent, secondary, danger }

/// Full-width (or natural-width) rounded button.
class AppButton extends StatelessWidget {
  const AppButton({super.key, required this.label, required this.onTap, this.kind = ButtonKind.primary, this.icon, this.busy = false, this.height = 54, this.expand = true});
  final String label;
  final VoidCallback? onTap;
  final ButtonKind kind;
  final IconData? icon;
  final bool busy;
  final double height;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (bg, fg, border) = switch (kind) {
      ButtonKind.primary => (c.ink, c.bg, null),
      ButtonKind.accent => (c.accent, Colors.white, null),
      ButtonKind.secondary => (c.surface, c.ink, c.line),
      ButtonKind.danger => (c.surface, c.hard, c.badBg),
    };
    final disabled = onTap == null || busy;
    return Semantics(
      button: true,
      enabled: !disabled,
      child: Pressable(
        onTap: disabled ? null : onTap,
        child: AnimatedOpacity(
          duration: const Duration(milliseconds: 150),
          opacity: onTap == null ? 0.45 : 1,
          child: Container(
            height: height,
            width: expand ? double.infinity : null,
            padding: const EdgeInsets.symmetric(horizontal: 18),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(height >= 50 ? 16 : 12),
              border: border == null ? null : Border.all(color: border),
            ),
            alignment: Alignment.center,
            child: busy
                ? SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.2, color: fg))
                : Row(mainAxisSize: MainAxisSize.min, children: [
                    if (icon != null) ...[Icon(icon, size: 19, color: fg), const SizedBox(width: 8)],
                    Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: fg, fontSize: 15, fontWeight: FontWeight.w600))),
                  ]),
          ),
        ),
      ),
    );
  }
}

/// Pill-shaped chip that animates between selected and not.
class ChoicePill extends StatelessWidget {
  const ChoicePill({super.key, required this.label, required this.selected, required this.onTap, this.trailing});
  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Pressable(
      onTap: onTap,
      haptic: true,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOut,
        height: 34,
        padding: const EdgeInsets.symmetric(horizontal: 13),
        decoration: BoxDecoration(
          color: selected ? c.ink : c.surface,
          borderRadius: BorderRadius.circular(17),
          border: Border.all(color: selected ? c.ink : c.line),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: selected ? c.bg : c.ink)),
          if (trailing != null) ...[const SizedBox(width: 6), Text(trailing!, style: TextStyle(fontSize: 13, color: selected ? c.bg.withValues(alpha: 0.7) : c.muted))],
        ]),
      ),
    );
  }
}

/// Segmented control with a sliding white thumb.
class Segmented<T> extends StatelessWidget {
  const Segmented({super.key, required this.options, required this.value, required this.onChanged, this.height = 40});
  final List<(T, String)> options;
  final T value;
  final ValueChanged<T> onChanged;
  final double height;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final index = options.indexWhere((o) => o.$1 == value).clamp(0, options.length - 1);
    return Container(
      height: height,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(12)),
      child: LayoutBuilder(builder: (context, box) {
        final w = box.maxWidth / options.length;
        return Stack(children: [
          AnimatedPositioned(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            left: w * index,
            top: 0,
            bottom: 0,
            width: w,
            child: Container(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(10),
                boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 4, offset: const Offset(0, 1))],
              ),
            ),
          ),
          Row(children: [
            for (final (v, label) in options)
              Expanded(
                child: Semantics(
                  button: true,
                  selected: v == value,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      onChanged(v);
                    },
                    child: Center(
                      child: AnimatedDefaultTextStyle(
                        duration: const Duration(milliseconds: 180),
                        style: TextStyle(fontFamily: 'Inter', fontSize: 13, fontWeight: FontWeight.w600, color: v == value ? c.ink : c.ink2),
                        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
        ]);
      }),
    );
  }
}

/// Fades and slides its child in once, after [index] × 35 ms (for staggered lists).
class Appear extends StatelessWidget {
  const Appear({super.key, required this.child, this.index = 0});
  final Widget child;
  final int index;

  @override
  Widget build(BuildContext context) {
    final delay = (index.clamp(0, 10)) * 35;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0.0, end: 1.0),
      duration: Duration(milliseconds: 260 + delay),
      curve: Interval(delay / (260 + delay), 1, curve: Curves.easeOutCubic),
      builder: (context, t, child) => Opacity(opacity: t, child: Transform.translate(offset: Offset(0, (1 - t) * 10), child: child)),
      child: child,
    );
  }
}

/// A number that counts up when it first shows and when it changes.
class CountUp extends StatelessWidget {
  const CountUp(this.value, {super.key, required this.style, this.suffix = ''});
  final int value;
  final TextStyle style;
  final String suffix;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0.0, end: value.toDouble()),
      duration: const Duration(milliseconds: 650),
      curve: Curves.easeOutCubic,
      builder: (context, v, _) => Text('${v.round()}$suffix', style: style.copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
    );
  }
}

/// A thin rounded progress bar that animates to [value] (0–1).
class ProgressLine extends StatelessWidget {
  const ProgressLine(this.value, {super.key, this.color, this.height = 6, this.track});
  final double value;
  final Color? color;
  final Color? track;
  final double height;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ClipRRect(
      borderRadius: BorderRadius.circular(height),
      child: Container(
        height: height,
        color: track ?? c.sunken,
        alignment: Alignment.centerLeft,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0.0, end: value.clamp(0.0, 1.0)),
          duration: const Duration(milliseconds: 600),
          curve: Curves.easeOutCubic,
          builder: (context, v, _) => FractionallySizedBox(
            widthFactor: v,
            child: Container(decoration: BoxDecoration(color: color ?? c.ink, borderRadius: BorderRadius.circular(height))),
          ),
        ),
      ),
    );
  }
}

/// Rounded check box with an animated tick.
class CheckBubble extends StatelessWidget {
  const CheckBubble({super.key, required this.checked, this.onTap, this.size = 24, this.round = false});
  final bool checked;
  final VoidCallback? onTap;
  final double size;
  final bool round;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      checked: checked,
      button: onTap != null,
      child: Pressable(
        onTap: onTap,
        haptic: true,
        scale: 0.85,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: checked ? (round ? c.easy : c.ink) : Colors.transparent,
            borderRadius: BorderRadius.circular(round ? size : 7),
            border: Border.all(color: checked ? (round ? c.easy : c.ink) : c.faint, width: 2),
          ),
          child: AnimatedScale(
            scale: checked ? 1 : 0,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutBack,
            child: Icon(Icons.check_rounded, size: size * 0.65, color: round ? Colors.white : c.bg),
          ),
        ),
      ),
    );
  }
}

/// Grey placeholder block that gently pulses while data loads.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.height = 64, this.radius = 16});
  final double height;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FadeTransition(
      opacity: Tween(begin: 0.45, end: 1.0).animate(_a),
      child: Container(height: widget.height, decoration: BoxDecoration(color: c.sunken, borderRadius: BorderRadius.circular(widget.radius))),
    );
  }
}

/// A few skeleton blocks for a loading list.
class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.count = 4, this.height = 72});
  final int count;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      for (var i = 0; i < count; i++) ...[if (i > 0) const SizedBox(height: 10), Skeleton(height: height)],
    ]);
  }
}

/// Opens [page] with the app's transition.
Future<T?> push<T>(BuildContext context, Widget page) => Navigator.of(context).push<T>(MaterialPageRoute(builder: (_) => page));

void toast(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), duration: const Duration(seconds: 3)));
}
