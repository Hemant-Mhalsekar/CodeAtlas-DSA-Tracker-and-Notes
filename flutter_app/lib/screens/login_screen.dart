import 'package:flutter/material.dart';

import '../api.dart';
import '../state.dart';
import '../util.dart';
import '../widgets.dart';

/// Sign in with email and password, or with a one-time code from the website.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool _withCode = false;
  bool _busy = false;
  String? _error;
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final app = AppScope.read(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = _withCode
          ? await app.api.post('/auth/app/exchange', {'code': _code.text.trim()})
          : await app.api.post('/auth/app/login', {'email': _email.text.trim(), 'password': _password.text});
      await app.signIn(res['token'] as String, Map<String, dynamic>.from(res['user'] as Map));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.offline ? "Couldn't reach CodeAtlas. The server may be waking up; try again in a minute." : e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 64,
                        height: 64,
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(colors: [brandLight, brand], begin: Alignment.topLeft, end: Alignment.bottomRight),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: const Icon(Icons.radio_button_checked_rounded, color: Colors.white, size: 34),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Text('CodeAtlas', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                    const SizedBox(height: 6),
                    Text('Plan, revise and track your DSA practice.', textAlign: TextAlign.center, style: TextStyle(color: scheme.onSurfaceVariant)),
                    const SizedBox(height: 28),
                    SegmentedButton<bool>(
                      segments: const [
                        ButtonSegment(value: false, label: Text('Email'), icon: Icon(Icons.mail_outline_rounded)),
                        ButtonSegment(value: true, label: Text('Code'), icon: Icon(Icons.key_rounded)),
                      ],
                      selected: {_withCode},
                      onSelectionChanged: (s) => setState(() {
                        _withCode = s.first;
                        _error = null;
                      }),
                    ),
                    const SizedBox(height: 18),
                    if (_withCode) ...[
                      TextField(
                        controller: _code,
                        textCapitalization: TextCapitalization.characters,
                        autocorrect: false,
                        style: const TextStyle(fontFamily: 'monospace', fontSize: 20, letterSpacing: 4),
                        textAlign: TextAlign.center,
                        decoration: const InputDecoration(labelText: 'Sign-in code', hintText: 'ABCD 1234', border: OutlineInputBorder()),
                        onSubmitted: (_) => _submit(),
                      ),
                      const SizedBox(height: 8),
                      Text('On the website, open Settings → Phone app → Get a code.', style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
                    ] else ...[
                      TextField(
                        controller: _email,
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.email],
                        autocorrect: false,
                        decoration: const InputDecoration(labelText: 'Email', border: OutlineInputBorder()),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _password,
                        obscureText: true,
                        autofillHints: const [AutofillHints.password],
                        decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()),
                        onSubmitted: (_) => _submit(),
                      ),
                      const SizedBox(height: 8),
                      Text('Signed up with Google? Use a code instead.', style: TextStyle(fontSize: 13, color: scheme.onSurfaceVariant)),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: TextStyle(color: scheme.error)),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                      child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Sign in'),
                    ),
                    const SizedBox(height: 16),
                    TextButton(onPressed: () => openLink('$websiteUrl/signup'), child: const Text('New here? Create an account on the website')),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
