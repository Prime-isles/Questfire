import '@rainbow-me/rainbowkit/styles.css';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { WagmiProvider } from 'wagmi';
import { RainbowKitProvider, lightTheme } from '@rainbow-me/rainbowkit';
import { config } from '@/config/wagmi';
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WalletProvider } from "@/contexts/WalletContext";
import { RoleProvider } from "@/contexts/RoleContext";
import { QuestArenaProvider } from "@/contexts/QuestArenaContext";

import RoleSelect from "./pages/RoleSelect";
import ClientDashboard from "./pages/client/ClientDashboard";
import CreateQuest from "./pages/client/CreateQuest";
import FundBudget from "./pages/client/FundBudget";
import QuestFeed from "./pages/participant/QuestFeed";
import QuestDetail from "./pages/participant/QuestDetail";
import SubmitProof from "./pages/participant/SubmitProof";
import MySubmissions from "./pages/participant/MySubmissions";
import ParticipantDashboard from "./pages/participant/ParticipantDashboard";
import AdminDashboard from "./pages/admin/AdminDashboard";
import ManualOverrideQueue from "./pages/admin/ManualOverrideQueue";
import ClientQuestPreview from "./pages/client/ClientQuestPreview";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <WagmiProvider config={config}>
    <QueryClientProvider client={queryClient}>
      <RainbowKitProvider theme={lightTheme({
        accentColor: 'hsl(143 25% 45%)',
        accentColorForeground: 'white',
        borderRadius: 'medium',
        fontStack: 'system',
      })}>
        <TooltipProvider>
          <WalletProvider>
            <QuestArenaProvider>
              <RoleProvider>
                <Toaster />
                <Sonner />
                <BrowserRouter>
                  <Routes>
                    <Route path="/" element={<RoleSelect />} />
                    <Route path="/client" element={<ClientDashboard />} />
                    <Route path="/client/create" element={<CreateQuest />} />
                    <Route path="/client/fund" element={<FundBudget />} />
                    <Route path="/client/quest-preview/:id" element={<ClientQuestPreview />} />
                    <Route path="/participant" element={<QuestFeed />} />
                    <Route path="/participant/dashboard" element={<ParticipantDashboard />} />
                    <Route path="/participant/quest/:id" element={<QuestDetail />} />
                    <Route path="/participant/submit/:id" element={<SubmitProof />} />
                    <Route path="/participant/submissions" element={<MySubmissions />} />
                    <Route path="/main/admin" element={<AdminDashboard />} />
                    <Route path="/main/admin/queue" element={<ManualOverrideQueue />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </BrowserRouter>
              </RoleProvider>
            </QuestArenaProvider>
          </WalletProvider>
        </TooltipProvider>
      </RainbowKitProvider>
    </QueryClientProvider>
  </WagmiProvider>
);

export default App;
