
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  PenLine,
  ShieldCheck,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { Alert, Button } from '../components/ui.jsx';
import { DEMO_PASSWORDS } from '../api/auth.js';

const DASHBOARD_BY_ROLE = {
  student: '/student',
  examiner: '/examiner',
  admin: '/admin',
};

const DEMO_ACCOUNTS = [
  {
    role: 'student',
    label: 'Student',
    email: 'student@inkora.test',
    who: 'Faheem Ud Din Zia',
  },
  {
    role: 'examiner',
    label: 'Examiner',
    email: 'examiner@inkora.test',
    who: 'Dr Waqar Mehmood',
  },
  {
    role: 'admin',
    label: 'Administrator',
    email: 'admin@inkora.test',
    who: 'Muhammad Shawal',
  },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return (
      <Navigate
        to={DASHBOARD_BY_ROLE[user.role]}
        replace
      />
    );
  }

  const fillDemo = (account) => {
    setEmail(account.email);
    setPassword(DEMO_PASSWORDS[account.role]);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError('');
    setSubmitting(true);

    try {
      const loggedIn = await login(email, password);

      navigate(DASHBOARD_BY_ROLE[loggedIn.role], {
        replace: true,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login">

      {/* LEFT SIDE - ORIGINAL LOGIN FORM */}

      <div className="login-left">

        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <PenLine size={18} />
          </span>

          <div>
            <div className="brand-name">INKORA</div>
            <div className="brand-sub">
              Digital handwritten exams
            </div>
          </div>
        </div>

        <form
          className="login-form"
          onSubmit={handleSubmit}
          noValidate
        >

          <div>
            <h1>Sign in</h1>
            <p className="lead">Use the email or roll number your university gave you.</p>
          </div>

          {error && (
            <div role="alert" aria-live="assertive">
              <Alert tone="error">
                {error}
              </Alert>
            </div>
          )}

          {/* EMAIL */}

          <label className="field">
            <span className="field-label">
              Email or roll number
            </span>

            <input
              type="text"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="e.g. 58063 or name@university.edu"
            />
          </label>

          {/* PASSWORD */}

          <label className="field">
            <span className="field-label">
              Password
            </span>

            <span className="pw-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="icon-btn pw-toggle"
                onClick={() =>
                  setShowPassword((s) => !s)
                }
                aria-label={
                  showPassword
                    ? 'Hide password'
                    : 'Show password'
                }
                aria-pressed={showPassword}
              >
                {showPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </span>
          </label>

          {/* SIGN IN BUTTON */}

          <Button
            type="submit"
            size="lg"
            className="wide"
            icon={ArrowRight}
            disabled={submitting}
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="login-note" style={{ textAlign: 'center' }}>
            Forgot your password? Contact the exam office or your examiner.
          </p>

          {/* SECURITY */}

          <div
            className="row muted"
            style={{
              fontSize: 13,
              justifyContent: 'center',
            }}
          >
            <ShieldCheck
              size={15}
              aria-hidden="true"
            />
            Protected university access
          </div>

          {/* DEMO ACCOUNTS: hidden by default, for the supervisor demo only */}

          <details className="demo-box">
            <summary>Demo accounts (for the supervisor demo)</summary>

            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.role}
                  type="button"
                  onClick={() => fillDemo(account)}
                >
                  <strong>{account.label}</strong>
                  <span>{account.who}</span>
                </button>
              ))}
            </div>

            <span className="login-note">
              Choose an account to fill the form, then press Sign in.
            </span>
          </details>

        </form>

        <div
          className="login-note"
          style={{ marginTop: 'auto' }}
        >
          Riphah School of Computing &amp; Innovation · Lahore
        </div>

      </div>

      {/* RIGHT SIDE - SECOND LOGIN PAGE DESIGN */}

      <div className="login-right">

        <div className="st-login-tag">
          <PenLine size={14} />
          A little more human. A lot more secure.
        </div>

        {/* HANDWRITING SVG ILLUSTRATION */}

        <svg
          className="st-login-art"
          viewBox="0 0 340 160"
          fill="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            y1="80"
            x2="340"
            y2="80"
            stroke="#e5e7eb"
          />

          <line
            x1="0"
            y1="110"
            x2="340"
            y2="110"
            stroke="#e5e7eb"
          />

          <path
            d="M20 110 C 40 60, 62 50, 72 100 S 98 130, 124 92 S 160 60, 182 98 S 210 118, 232 92 L 276 52"
            stroke="#4338ca"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <path
            d="M276 52 L 292 38"
            stroke="#4338ca"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>

        {/* RIGHT SIDE CONTENT */}

        <div className="st-login-copy">

          <h2>
            Write naturally.
            <br />
            Submit securely.
          </h2>

          <p>
            Space to think. Freedom to write by hand.
            Confidence that every stroke is safe.
          </p>

          {/* FEATURE CHIPS */}

          <div className="st-login-chips">

            <span>
              <Cloud size={13} />
              Always autosaving
            </span>

            <span>
              <CheckCircle2 size={13} />
              Secure submissions
            </span>

            <span>
              <ShieldCheck size={13} />
              Your answers are saved as you write
            </span>

          </div>

        </div>

      </div>

    </div>
  );
}
