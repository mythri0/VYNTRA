import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  User, 
  Building2, 
  Briefcase, 
  ArrowRight, 
  CheckCircle2, 
  Eye, 
  EyeOff, 
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  X
} from 'lucide-react';
import { VyntraLogo } from './VyntraLogo';
import { AuthService, VyntraUser } from '../services/authService';

interface AuthGatewayProps {
  onAuthenticated: (user: VyntraUser) => void;
  initialMode?: 'login' | 'register';
  onClose?: () => void;
}

export const AuthGateway: React.FC<AuthGatewayProps> = ({ onAuthenticated, initialMode = 'login', onClose }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);

  // Client form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  
  // Admin form states
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [isAdminLoading, setIsAdminLoading] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Client submit handler
  const handleClientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Please provide a valid corporate email address.');
      return;
    }

    if (!password || password.length < 6) {
      setError('Password must contain at least 6 characters.');
      return;
    }

    setIsLoading(true);
    try {
      if (mode === 'login') {
        const res = await AuthService.login(email, 'client', password);
        if (res.success && res.user) {
          onAuthenticated(res.user);
        } else {
          setError(res.error || 'Authentication failed. Please check your credentials.');
        }
      } else {
        if (!name.trim()) {
          setError('Please provide your full legal or professional name.');
          return;
        }
        const res = await AuthService.register({
          name,
          email,
          password,
          organization: organization || 'Enterprise Client',
          title: jobTitle || 'Operations Lead',
          role: 'client'
        });
        if (res.success && res.user) {
          onAuthenticated(res.user);
        } else {
          setError(res.error || 'Registration failed.');
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Dedicated Admin submit handler (Protected via backend Redis + RBAC)
  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);

    if (!adminEmail.trim() || !adminPasscode.trim() || !adminPassword || adminPassword.length < 6) {
      setAdminError('Administrator email, password (min 6 chars), and master passcode are required.');
      return;
    }

    setIsAdminLoading(true);
    try {
      const res = await AuthService.login(adminEmail.trim().toLowerCase(), 'admin', adminPassword, adminPasscode.trim());
      if (res.success && res.user) {
        onAuthenticated(res.user);
      } else {
        setAdminError(res.error || 'Admin verification failed.');
      }
    } finally {
      setIsAdminLoading(false);
    }
  };

  return (
    <div 
      className="h-screen w-full flex flex-col items-center justify-between px-4 py-3 sm:py-5 overflow-hidden font-sans relative selection:bg-blue-600 selection:text-white"
      style={{ backgroundColor: '#050811' }}
    >
      
      {/* Top Right Discreet Admin Access & Close Button */}
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setIsAdminModalOpen(true);
            setAdminError(null);
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 border border-slate-700 hover:border-blue-500/60 text-slate-300 hover:text-white text-xs font-semibold tracking-wide transition-all shadow-md hover:shadow-blue-500/20 cursor-pointer group"
          title="Executive Leadership Access"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-blue-400 group-hover:text-blue-300 transition-colors" />
          <span>Admin</span>
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-900/90 border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-white transition-all cursor-pointer"
            aria-label="Close"
            title="Return to VYNTRA"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Subtle background ambient glow */}
      <div className="absolute top-1/4 left-1/4 w-[400px] h-[400px] bg-blue-600/15 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-indigo-600/15 rounded-full blur-[130px] pointer-events-none" />

      {/* 1. Header with explicitly styled pure white title and crisp visible subtitle */}
      <div className="text-center flex flex-col items-center z-10 pt-1 shrink-0">
        <div className="bg-slate-900 border border-slate-700 px-3.5 py-1.5 rounded-full shadow-lg mb-2 flex items-center gap-2.5">
          <VyntraLogo size="sm" lightMode={false} showTagline={false} />
          <span className="text-[10px] font-mono tracking-widest uppercase text-cyan-400 font-bold border-l border-slate-700 pl-2.5">
            Client Portal
          </span>
        </div>

        {/* Crisp Pure White Heading */}
        <h1 
          className="text-base sm:text-lg font-extrabold tracking-tight"
          style={{ color: '#FFFFFF', textShadow: '0 2px 10px rgba(0, 0, 0, 0.7)' }}
        >
          Enterprise Operations Intelligence
        </h1>
        
        {/* Bright Light-Slate Subtitle */}
        <p 
          className="text-[11.5px] sm:text-xs font-medium mt-1 max-w-sm"
          style={{ color: '#E2E8F0' }}
        >
          Restricted access portal for certified stakeholders and leadership.
        </p>
      </div>

      {/* 2. Main Authentication Card (General Client Portal) */}
      <div className="w-full max-w-[430px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-10 shrink-0">
        
        {/* Tab Header: Sign In vs Sign Up */}
        <div className="flex border-b border-slate-200 text-xs font-bold text-slate-600 bg-slate-50/70">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-3 text-center transition-all cursor-pointer border-b-2 text-xs font-bold ${
              mode === 'login'
                ? 'border-blue-600 text-blue-600 bg-white shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-3 text-center transition-all cursor-pointer border-b-2 text-xs font-bold ${
              mode === 'register'
                ? 'border-blue-600 text-blue-600 bg-white shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
        </div>

        {/* Form Content */}
        <div className="p-4 sm:p-5">
          
          {error && (
            <div className="mb-3 p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center gap-2 font-medium">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-500" />
              <div className="leading-tight">{error}</div>
            </div>
          )}

          <form onSubmit={handleClientSubmit} className="space-y-3">
            
            {/* Registration Fields */}
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                    Full Legal / Professional Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Dr. Arthur Vance"
                      className="w-full pl-8.5 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium text-slate-900 placeholder:text-slate-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                      Organization
                    </label>
                    <div className="relative">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={organization}
                        onChange={e => setOrganization(e.target.value)}
                        placeholder="Company Name"
                        className="w-full pl-8.5 pr-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                      Role / Title
                    </label>
                    <div className="relative">
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={jobTitle}
                        onChange={e => setJobTitle(e.target.value)}
                        placeholder="VP Operations"
                        className="w-full pl-8.5 pr-2 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Email Address */}
            <div>
              <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                Corporate Email Address <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="executive@company.com"
                  className="w-full pl-8.5 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium text-slate-900 placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-0.5">
                <label className="block text-[11px] font-bold text-slate-800">
                  Password <span className="text-rose-500">*</span>
                </label>
                {mode === 'login' && (
                  <span className="text-[10px] text-blue-600 font-semibold hover:underline cursor-pointer">
                    Forgot?
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-8.5 pr-9 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all font-medium text-slate-900 placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-0.5 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Submit CTA Button */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer mt-2 bg-blue-600 hover:bg-blue-700 shadow-blue-600/25 ${
                isLoading ? 'opacity-70 cursor-not-allowed' : ''
              }`}
            >
              {isLoading ? (
                <span>Authenticating Session...</span>
              ) : (
                <>
                  <span>
                    {mode === 'login' ? 'Sign In to Portal' : 'Create Account & Enter'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          {/* Compliance & Security Badges */}
          <div className="mt-4 pt-2.5 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500 font-medium">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              SOC2 Type II &amp; ISO 27001 Protocol
            </span>
            <span>256-bit AES Encryption</span>
          </div>
        </div>

      </div>

      {/* 3. High-Contrast Footer */}
      <div 
        className="text-center text-[11px] font-medium pb-1 shrink-0"
        style={{ color: '#CBD5E1' }}
      >
        VYNTRA Operations &amp; Digital Advisory Engine • Production Environment
      </div>

      {/* =================================================================== */}
      {/* EXCLUSIVE PROTECTED ADMIN LOGIN MODAL */}
      {/* =================================================================== */}
      {isAdminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-[420px] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden p-6 text-white relative ring-1 ring-blue-500/20">
            
            {/* Close Button */}
            <button
              onClick={() => setIsAdminModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close Admin Login"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Executive Administrator Login</h3>
                <p className="text-[11px] text-slate-400">Restricted to authorized VYNTRA principals</p>
              </div>
            </div>

            {adminError && (
              <div className="mb-4 p-2.5 rounded-lg bg-rose-950/80 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{adminError}</span>
              </div>
            )}

            <form onSubmit={handleAdminSubmit} className="space-y-3.5">
              
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={e => setAdminEmail(e.target.value)}
                    placeholder="admin@vyntra.com"
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    value={adminPassword}
                    onChange={e => setAdminPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-9 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword(!showAdminPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                    Executive Master Passcode
                  </label>
                </div>
                <input
                  type="password"
                  required
                  value={adminPasscode}
                  onChange={e => setAdminPasscode(e.target.value)}
                  placeholder="Enter secret master key"
                  className="w-full px-3 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={isAdminLoading}
                className="w-full mt-2 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70"
              >
                {isAdminLoading ? (
                  <span>Verifying Master Credentials...</span>
                ) : (
                  <>
                    <span>Authenticate as Administrator</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-4 pt-3 border-t border-slate-800 text-[10px] text-slate-500 text-center">
              Restricted Area • Unauthorized access attempts are monitored and logged
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
