import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Outlet } from 'react-router';
import './styles/tokens.css';
import './styles/console.css';
import './commerce/commerce.css';
import './apinum/apinum.css';
import { SignIn, Code, SetPassword, Forgot } from './auth/pages';
import { SessionProvider } from './auth/session';
import { Landing, NetworkShell, NoAccess, NoNetwork } from './shell/Shell';
import { Board, Member } from './coex/Board';
import { Conversations, ConversationView } from './coex/Conversations';
import { AccessLog, Dashboard, FollowUp } from './coex/Figures';
import { Settings } from './coex/Settings';

// Commerce concept (BRD v0.2), loaded on demand so the Coexistence screens stay as they were.
const Overview = lazy(() => import('./commerce/Overview').then((m) => ({ default: m.Overview })));
const Catalogs = lazy(() => import('./commerce/Catalogs').then((m) => ({ default: m.Catalogs })));
const CatalogView = lazy(() => import('./commerce/CatalogView').then((m) => ({ default: m.CatalogView })));
const Send = lazy(() => import('./commerce/Send').then((m) => ({ default: m.Send })));
const Messages = lazy(() => import('./commerce/Messages').then((m) => ({ default: m.Messages })));
const Checkout = lazy(() => import('./commerce/Checkout').then((m) => ({ default: m.Checkout })));
const Connection = lazy(() => import('./commerce/Connection').then((m) => ({ default: m.Connection })));

const OwnerPage = lazy(() => import('./owner/OwnerPage'));
const ChannelPage = lazy(() => import('./apinum/pages').then((m) => ({ default: m.ChannelPage })));
const ApiConversationView = lazy(() => import('./apinum/pages').then((m) => ({ default: m.ApiConversationView })));
const Signed = () => <SessionProvider><Outlet /></SessionProvider>;

// /i/:token: the owner's pages (no sign-in). Sign-in pages are shared with CP-9; /n/:networkId/* are Coexistence's own screens.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/i/:token" element={<OwnerPage />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/sign-in/code" element={<Code />} />
          <Route path="/set-password/:token" element={<SetPassword />} />
          <Route path="/forgot-password" element={<Forgot />} />
          <Route path="/no-network" element={<NoNetwork />} />
          <Route element={<Signed />}>
            <Route path="/" element={<Landing />} />
            <Route path="/no-access" element={<NoAccess />} />
            <Route path="/n/:networkId" element={<NetworkShell />}>
              <Route path="board" element={<Board />} />
              <Route path="members/:memberId" element={<Member />} />
              <Route path="channels/:channelId" element={<ChannelPage />} />
              <Route path="conversations/api/:convId" element={<ApiConversationView />} />
              <Route path="conversations" element={<Conversations />} />
              <Route path="conversations/:conversationId" element={<ConversationView />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="follow-up" element={<FollowUp />} />
              <Route path="access-log" element={<AccessLog />} />
              <Route path="settings" element={<Settings />} />
              <Route path="commerce" element={<Overview />} />
              <Route path="commerce/catalogs" element={<Catalogs />} />
              <Route path="commerce/catalogs/:catalogId" element={<CatalogView />} />
              <Route path="commerce/send" element={<Send />} />
              <Route path="commerce/messages" element={<Messages />} />
              <Route path="commerce/checkout" element={<Checkout />} />
              <Route path="commerce/connection" element={<Connection />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
