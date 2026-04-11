import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WalletProvider } from "@/contexts/WalletContext";
import { RoleProvider } from "@/contexts/RoleContext";

import RoleSelect from "./pages/RoleSelect";
import ClientDashboard from "./pages/client/ClientDashboard";
import CreateQuest from "./pages/client/CreateQuest";
import FundBudget from "./pages/client/FundBudget";
import QuestFeed from "./pages/participant/QuestFeed";
import QuestDetail from "./pages/participant/QuestDetail";
import SubmitProof from "./pages/participant/SubmitProof";
import MySubmissions from "./pages/participant/MySubmissions";
import AdminDashboard from "./pages/admin/AdminDashboard";
import ManualOverrideQueue from "./pages/admin/ManualOverrideQueue";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <WalletProvider>
        <RoleProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RoleSelect />} />
              <Route path="/client" element={<ClientDashboard />} />
              <Route path="/client/create" element={<CreateQuest />} />
              <Route path="/client/fund" element={<FundBudget />} />
              <Route path="/participant" element={<QuestFeed />} />
              <Route path="/participant/quest/:id" element={<QuestDetail />} />
              <Route path="/participant/submit/:id" element={<SubmitProof />} />
              <Route path="/participant/submissions" element={<MySubmissions />} />
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/queue" element={<ManualOverrideQueue />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </RoleProvider>
      </WalletProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
