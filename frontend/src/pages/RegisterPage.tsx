import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/AuthLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { toApiError } from '../lib/api-error';
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from '../lib/validators';

interface RegisterErrors {
  name: string | null;
  email: string | null;
  password: string | null;
  confirmPassword: string | null;
}

interface RegisterTouched {
  name: boolean;
  email: boolean;
  password: boolean;
  confirmPassword: boolean;
}

export function RegisterPage() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [errors, setErrors] = useState<RegisterErrors>({
    name: null,
    email: null,
    password: null,
    confirmPassword: null,
  });
  const [touched, setTouched] = useState<RegisterTouched>({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [formDetails, setFormDetails] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const handleNameChange = (value: string) => {
    setName(value);
    if (touched.name) {
      setErrors((prev) => ({ ...prev, name: validateName(value) }));
    }
  };

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (touched.email || errors.email) {
      setErrors((prev) => ({ ...prev, email: validateEmail(value) }));
    }
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (touched.password) {
      setErrors((prev) => ({
        ...prev,
        password: validatePassword(value),
        confirmPassword: touched.confirmPassword
          ? validateConfirmPassword(value, confirmPassword)
          : prev.confirmPassword,
      }));
    }
  };

  const handleConfirmChange = (value: string) => {
    setConfirmPassword(value);
    if (touched.confirmPassword) {
      setErrors((prev) => ({
        ...prev,
        confirmPassword: validateConfirmPassword(password, value),
      }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }

    const nextErrors: RegisterErrors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validatePassword(password),
      confirmPassword: validateConfirmPassword(password, confirmPassword),
    };

    setTouched({ name: true, email: true, password: true, confirmPassword: true });
    setErrors(nextErrors);

    if (nextErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }
    if (nextErrors.confirmPassword) {
      confirmRef.current?.focus();
      return;
    }

    setFormError(null);
    setFormDetails([]);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      await register(name.trim(), email.trim(), password);
      showToast('Account created', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      const apiErr = toApiError(err);
      if (apiErr.status === 409) {
        setErrors((prev) => ({
          ...prev,
          email: 'An account with this email already exists',
        }));
        emailRef.current?.focus();
      } else {
        setFormError(apiErr.message);
        setFormDetails(apiErr.details ?? []);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Reserve tickets for concerts, conferences, sports, and theatre."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="space-y-1.5 rounded-[var(--radius-control)] border border-danger-600/25 bg-danger-50 px-3.5 py-3 text-sm text-danger-700"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">{formError}</span>
            </div>
            {formDetails.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-7 text-xs">
                {formDetails.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Input
          ref={nameRef}
          label="Full name"
          name="name"
          type="text"
          autoComplete="name"
          enterKeyHint="next"
          placeholder="Jane Doe"
          value={name}
          error={errors.name}
          onChange={(e) => handleNameChange(e.target.value)}
          onBlur={() => {
            setTouched((prev) => ({ ...prev, name: true }));
            setErrors((prev) => ({ ...prev, name: validateName(name) }));
          }}
        />

        <Input
          ref={emailRef}
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="you@example.com"
          value={email}
          error={errors.email}
          onChange={(e) => handleEmailChange(e.target.value)}
          onBlur={() => {
            setTouched((prev) => ({ ...prev, email: true }));
            setErrors((prev) => ({ ...prev, email: validateEmail(email) }));
          }}
        />

        <Input
          ref={passwordRef}
          label="Password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          enterKeyHint="next"
          hint="8 to 72 characters"
          placeholder="Create a strong password"
          value={password}
          error={errors.password}
          onChange={(e) => handlePasswordChange(e.target.value)}
          onBlur={() => {
            setTouched((prev) => ({ ...prev, password: true }));
            setErrors((prev) => ({ ...prev, password: validatePassword(password) }));
          }}
          rightAdornment={
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          }
        />

        <Input
          ref={confirmRef}
          label="Confirm password"
          name="confirmPassword"
          type={showConfirmPassword ? 'text' : 'password'}
          autoComplete="new-password"
          enterKeyHint="done"
          placeholder="Re-enter your password"
          value={confirmPassword}
          error={errors.confirmPassword}
          onChange={(e) => handleConfirmChange(e.target.value)}
          onBlur={() => {
            setTouched((prev) => ({ ...prev, confirmPassword: true }));
            setErrors((prev) => ({
              ...prev,
              confirmPassword: validateConfirmPassword(password, confirmPassword),
            }));
          }}
          rightAdornment={
            <button
              type="button"
              onClick={() => setShowConfirmPassword((visible) => !visible)}
              aria-label={
                showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'
              }
              aria-pressed={showConfirmPassword}
              className="rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          }
        />

        <div className="pt-1">
          <Button type="submit" fullWidth size="lg" loading={submitting}>
            Create account
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
