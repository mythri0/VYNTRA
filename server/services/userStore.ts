import bcrypt from 'bcryptjs';
import { UserRole } from './tokenService';

export interface BackendUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization: string;
  title: string;
  badge: string;
  avatarInitials: string;
  joinedAt: string;
  passwordHash: string;
}

export type SanitizedUser = Omit<BackendUserRecord, 'passwordHash'>;

const SALT_ROUNDS = 10;

// In-memory user directory seeded with VYNTRA's default accounts (passwords hashed with bcrypt)
const users = new Map<string, BackendUserRecord>();

function seedDefaultUsers(): void {
  if (users.size > 0) return;

  const adminHash = bcrypt.hashSync('VyntraAdmin2026!', SALT_ROUNDS);
  const clientHash = bcrypt.hashSync('ClientPartner2026!', SALT_ROUNDS);

  const defaults: BackendUserRecord[] = [
    {
      id: 'usr_admin_001',
      name: 'K Mythri Vaishnavi',
      email: 'admin@vyntra.com',
      role: 'admin',
      organization: 'VYNTRA Operations & Advisory',
      title: 'Managing Principal & Founder',
      badge: 'Executive Admin',
      avatarInitials: 'MV',
      joinedAt: '2026-01-01',
      passwordHash: adminHash,
    },
    {
      id: 'usr_admin_002',
      name: 'K Mythri Vaishnavi',
      email: 'mythrivaishnavik.int2027g3@gmail.com',
      role: 'admin',
      organization: 'VYNTRA Operations & Advisory',
      title: 'Managing Principal & Founder',
      badge: 'Executive Admin',
      avatarInitials: 'MV',
      joinedAt: '2026-01-01',
      passwordHash: adminHash,
    },
    {
      id: 'usr_client_001',
      name: 'Enterprise Client',
      email: 'client@enterprise.com',
      role: 'client',
      organization: 'Apex Manufacturing Corp',
      title: 'VP of Global Operations',
      badge: 'Enterprise Member',
      avatarInitials: 'EC',
      joinedAt: '2026-03-15',
      passwordHash: clientHash,
    },
  ];

  for (const u of defaults) {
    users.set(u.email.toLowerCase(), u);
  }
}

seedDefaultUsers();

export class UserStore {
  public static sanitize(user: BackendUserRecord): SanitizedUser {
    const { passwordHash: _ignored, ...safe } = user;
    return safe;
  }

  public static findByEmail(email: string): BackendUserRecord | undefined {
    return users.get(email.trim().toLowerCase());
  }

  public static findById(userId: string): BackendUserRecord | undefined {
    for (const u of users.values()) {
      if (u.id === userId) return u;
    }
    return undefined;
  }

  public static listAllSanitized(): SanitizedUser[] {
    return Array.from(users.values()).map((u) => this.sanitize(u));
  }

  public static async verifyPassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  public static async createUser(data: {
    name: string;
    email: string;
    password: string;
    organization: string;
    title: string;
    role: UserRole;
  }): Promise<BackendUserRecord> {
    const cleanEmail = data.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(data.password, SALT_ROUNDS);
    const initials =
      data.name
        .trim()
        .split(' ')
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('') || (data.role === 'admin' ? 'AD' : 'EN');

    const record: BackendUserRecord = {
      id: `usr_${Date.now()}`,
      name: data.name.trim(),
      email: cleanEmail,
      role: data.role,
      organization: data.organization.trim() || 'Enterprise Client',
      title: data.title.trim() || 'Operations Lead',
      badge: data.role === 'admin' ? 'Executive Admin' : 'Enterprise Member',
      avatarInitials: initials,
      joinedAt: new Date().toISOString().split('T')[0],
      passwordHash,
    };

    users.set(cleanEmail, record);
    return record;
  }
}

