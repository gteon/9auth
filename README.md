# 🔐 9Auth Service

**Enterprise-grade authentication service for all applications**

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node Version](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue.svg)](https://www.typescriptlang.org/)

## 🌟 Features

### 🎯 Core Authentication
- **Multi-Provider Support**: Local, Google, Facebook, GitHub, Microsoft, Apple
- **Single Sign-On (SSO)**: One login for all applications
- **Guest Mode**: Try before signup with seamless upgrade path
- **MFA Support**: Two-factor authentication for enhanced security
- **JWT Tokens**: Secure token-based authentication with refresh tokens

### 🚀 Scalability & Performance
- **Horizontal Scaling**: Redis-based session management
- **WebSocket Support**: Real-time authentication events
- **Circuit Breakers**: Graceful degradation under load
- **Rate Limiting**: Configurable per-endpoint limits
- **Prometheus Metrics**: Built-in monitoring and observability

### 🔧 Developer Experience
- **TypeScript SDK**: Type-safe client libraries
- **REST API**: Well-documented RESTful endpoints
- **WebSocket Events**: Real-time auth notifications
- **API Keys**: Secure server-to-server communication

### 🛡️ Security
- **OWASP Compliant**: Following security best practices
- **CSRF Protection**: Double-submit cookie pattern
- **XSS Prevention**: Input sanitization and CSP headers
- **SQL Injection Protection**: Parameterized queries with Prisma
- **Password Policies**: Configurable strength requirements
- **Audit Logging**: Complete activity tracking

## 📁 Project Structure

```
9Auth/
├── apps/
│   ├── api/                 # Backend API server
│   ├── portal/              # Auth portal UI
│   ├── sdk-js/             # JavaScript/TypeScript SDK
└── docker-compose.yml     # Development environment
```

## 🚀 Quick Start

### Prerequisites
- Node.js >= 20.0.0
- PostgreSQL >= 14
- Redis >= 7
- Docker & Docker Compose (optional)

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/gteon/9auth.git
cd 9auth
```

2. **Install dependencies**
```bash
npm install
```

3. **Set up environment variables**
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. **Start services with Docker**
```bash
docker-compose up -d postgres redis
```

5. **Run database migrations**
```bash
cd apps/api
npx prisma migrate dev
```

6. **Start development servers**
```bash
npm run dev
```

The services will be available at:
- API: http://localhost:3000
- Portal: http://localhost:5173
- WebSocket: ws://localhost:3000/ws

## 💻 SDK Usage

### JavaScript/TypeScript

```typescript
import Auth from '@gteon/auth-sdk';

const auth = new Auth({
  apiUrl: 'https://auth.khalak.fr',
  applicationId: 'your-app-id',
  apiKey: 'your-api-key' // Optional for client apps
});

// Login
const user = await auth.login({
  email: 'user@example.com',
  password: 'secure-password'
});

// Check authentication
if (auth.isAuthenticated) {
  console.log('Logged in as:', auth.user.username);
}

// OAuth login
window.location.href = auth.getOAuthUrl({
  provider: 'google',
  redirectUrl: 'https://yourapp.com/auth/callback'
});

// Handle OAuth callback
const user = await auth.handleOAuthCallback(code, 'google');

// Real-time events
auth.connectWebSocket();
```

## 🔌 API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - Login with email/password
- `POST /api/v1/auth/logout` - Logout
- `POST /api/v1/auth/refresh` - Refresh access token
- `GET /api/v1/auth/me` - Get current user

### OAuth
- `GET /api/v1/auth/oauth/:provider` - Initiate OAuth flow
- `GET /api/v1/auth/oauth/:provider/callback` - OAuth callback

### SSO
- `POST /api/v1/sso/exchange` - Exchange SSO token
- `GET /api/v1/sso/token` - Get SSO token

### Users
- `PATCH /api/v1/users/profile` - Update profile
- `POST /api/v1/users/change-password` - Change password
- `DELETE /api/v1/users/account` - Delete account

### Sessions
- `GET /api/v1/sessions` - List active sessions
- `DELETE /api/v1/sessions/:id` - Revoke session
- `POST /api/v1/sessions/revoke-all` - Revoke all sessions

## 🐳 Docker Deployment

### Development
```bash
docker-compose up
```

### Production
```bash
docker build -t gteon/9auth .
docker run -d \
  --name 9auth \
  -p 3000:3000 \
  -e DATABASE_URL=$DATABASE_URL \
  -e REDIS_URL=$REDIS_URL \
  gteon/9auth
```

### Kubernetes
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: 9auth
spec:
  replicas: 3
  selector:
    matchLabels:
      app: 9auth
  template:
    metadata:
      labels:
        app: 9auth
    spec:
      containers:
      - name: 9auth
        image: gteon/9auth:latest
        ports:
        - containerPort: 3000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: auth-secrets
              key: database-url
```

## 📊 Monitoring

The service exposes Prometheus metrics at `/metrics`:

- `auth_requests_total` - Total HTTP requests
- `auth_request_duration_seconds` - Request latency
- `auth_active_sessions` - Active user sessions
- `auth_websocket_connections` - WebSocket connections
- `auth_db_query_duration_seconds` - Database query performance

## 🔒 Security

### Environment Variables
```env
# Required
AUTH_DATABASE_URL=postgresql://user:pass@localhost:5678/auth_auth
AUTH_REDIS_URL=redis://:password@localhost:1234
AUTH_JWT_SECRET=your-256-bit-secret
AUTH_JWT_REFRESH_SECRET=another-256-bit-secret

# OAuth (optional)
AUTH_GOOGLE_CLIENT_ID=your-google-client-id
AUTH_GOOGLE_CLIENT_SECRET=your-google-secret
AUTH_FACEBOOK_APP_ID=your-facebook-app-id
AUTH_FACEBOOK_APP_SECRET=your-facebook-secret

# Security
AUTH_CORS_ORIGIN=https://yourapp.com
AUTH_RATE_LIMIT_MAX=100
AUTH_SESSION_TIMEOUT=3600
```

### Best Practices
1. Always use HTTPS in production
2. Enable MFA for admin accounts
3. Rotate JWT secrets regularly
4. Monitor audit logs for suspicious activity
5. Keep dependencies updated
6. Use API keys for server-to-server communication
7. Implement IP whitelisting for admin endpoints

## 🧪 Testing

```bash
# Unit tests
npm run test

# Integration tests
npm run test:integration

# E2E tests
npm run test:e2e

# Coverage report
npm run test:coverage
```

## 📈 Performance

The service is designed to handle:
- **10,000+ concurrent users** per instance
- **1,000+ requests/second** with horizontal scaling
- **Sub-100ms response times** for auth operations
- **99.9% uptime** with proper deployment

## 🤝 Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

- **Documentation**: [https://docs.khalak.fr/auth](https://docs.khalak.fr/auth)
- **Issues**: [GitHub Issues](https://github.com/gteon/9auth/issues)
- **Discord**: [Join our Discord](https://discord.gg/khalak)
- **Email**: support@khalak.fr

## 🙏 Acknowledgments

Built with these amazing technologies:
- [Node.js](https://nodejs.org/)
- [TypeScript](https://www.typescriptlang.org/)
- [Express.js](https://expressjs.com/)
- [Prisma](https://www.prisma.io/)
- [Redis](https://redis.io/)
- [Socket.IO](https://socket.io/)
- [React](https://reactjs.org/)
- [Vite](https://vitejs.dev/)

---

**Built with ❤️ by Bilal Khalak**