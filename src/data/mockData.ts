export type TaskType = 'photo' | 'video' | 'screenshot' | 'text';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export type ValidationStage = 'deterministic' | 'ai' | 'decision';

export interface Quest {
  id: string;
  title: string;
  description: string;
  taskType: TaskType;
  rewardPerSubmission: number;
  maxParticipants: number;
  currentParticipants: number;
  startDate: string;
  endDate: string;
  totalBudget: number;
  budgetRemaining: number;
  submissionCount: number;
  approvalRate: number;
  payoutTotal: number;
  status: 'active' | 'completed' | 'draft';
  clientAddress: string;
}

export interface Submission {
  id: string;
  questId: string;
  questTitle: string;
  participantAddress: string;
  proofType: TaskType;
  proofUrl: string;
  status: SubmissionStatus;
  rejectionReason?: string;
  payoutStatus: 'pending' | 'processing' | 'paid' | 'n/a';
  payoutEta?: string;
  validationStage: ValidationStage;
  submittedAt: string;
  reward: number;
}

export const mockQuests: Quest[] = [
  {
    id: 'q1',
    title: 'Share Your Camp Setup',
    description: 'Take a photo of your cozy camp setup and share it with the community. Show us your best outdoor living arrangement!',
    taskType: 'photo',
    rewardPerSubmission: 25,
    maxParticipants: 100,
    currentParticipants: 67,
    startDate: '2026-04-01',
    endDate: '2026-04-30',
    totalBudget: 2500,
    budgetRemaining: 825,
    submissionCount: 67,
    approvalRate: 89,
    payoutTotal: 1675,
    status: 'active',
    clientAddress: '0x1234...abcd',
  },
  {
    id: 'q2',
    title: 'Trail Review Video',
    description: 'Record a short video reviewing your favorite hiking trail. Include difficulty level, scenery highlights, and tips for fellow campers.',
    taskType: 'video',
    rewardPerSubmission: 50,
    maxParticipants: 50,
    currentParticipants: 23,
    startDate: '2026-04-05',
    endDate: '2026-05-05',
    totalBudget: 2500,
    budgetRemaining: 1350,
    submissionCount: 23,
    approvalRate: 92,
    payoutTotal: 1150,
    status: 'active',
    clientAddress: '0x1234...abcd',
  },
  {
    id: 'q3',
    title: 'Bug Report Screenshot',
    description: 'Find and screenshot any bugs in the Camp Haven beta app. Describe the issue clearly in your submission.',
    taskType: 'screenshot',
    rewardPerSubmission: 15,
    maxParticipants: 200,
    currentParticipants: 145,
    startDate: '2026-03-15',
    endDate: '2026-04-15',
    totalBudget: 3000,
    budgetRemaining: 825,
    submissionCount: 145,
    approvalRate: 78,
    payoutTotal: 2175,
    status: 'active',
    clientAddress: '0x5678...efgh',
  },
  {
    id: 'q4',
    title: 'Write a Campfire Story',
    description: 'Write an original short campfire story (200-500 words). Make it spooky, funny, or heartwarming — your choice!',
    taskType: 'text',
    rewardPerSubmission: 30,
    maxParticipants: 75,
    currentParticipants: 42,
    startDate: '2026-04-10',
    endDate: '2026-05-10',
    totalBudget: 2250,
    budgetRemaining: 990,
    submissionCount: 42,
    approvalRate: 85,
    payoutTotal: 1260,
    status: 'active',
    clientAddress: '0x5678...efgh',
  },
  {
    id: 'q5',
    title: 'Sunset Timelapse',
    description: 'Capture a beautiful timelapse video of a sunset from your favorite outdoor spot.',
    taskType: 'video',
    rewardPerSubmission: 75,
    maxParticipants: 30,
    currentParticipants: 30,
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    totalBudget: 2250,
    budgetRemaining: 0,
    submissionCount: 30,
    approvalRate: 95,
    payoutTotal: 2250,
    status: 'completed',
    clientAddress: '0x1234...abcd',
  },
];

export const mockSubmissions: Submission[] = [
  {
    id: 's1',
    questId: 'q1',
    questTitle: 'Share Your Camp Setup',
    participantAddress: '0xabcd...1234',
    proofType: 'photo',
    proofUrl: 'camp_setup_01.jpg',
    status: 'approved',
    payoutStatus: 'paid',
    validationStage: 'decision',
    submittedAt: '2026-04-08T14:30:00Z',
    reward: 25,
  },
  {
    id: 's2',
    questId: 'q2',
    questTitle: 'Trail Review Video',
    participantAddress: '0xabcd...1234',
    proofType: 'video',
    proofUrl: 'trail_review.mp4',
    status: 'pending',
    payoutStatus: 'pending',
    validationStage: 'ai',
    submittedAt: '2026-04-10T09:15:00Z',
    reward: 50,
  },
  {
    id: 's3',
    questId: 'q3',
    questTitle: 'Bug Report Screenshot',
    participantAddress: '0xabcd...1234',
    proofType: 'screenshot',
    proofUrl: 'bug_report.png',
    status: 'rejected',
    rejectionReason: 'Screenshot is too blurry to identify the bug. Please retake with higher resolution.',
    payoutStatus: 'n/a',
    validationStage: 'decision',
    submittedAt: '2026-04-07T11:45:00Z',
    reward: 15,
  },
  {
    id: 's4',
    questId: 'q4',
    questTitle: 'Write a Campfire Story',
    participantAddress: '0xefgh...5678',
    proofType: 'text',
    proofUrl: '',
    status: 'pending',
    payoutStatus: 'pending',
    validationStage: 'deterministic',
    submittedAt: '2026-04-11T08:00:00Z',
    reward: 30,
  },
  {
    id: 's5',
    questId: 'q1',
    questTitle: 'Share Your Camp Setup',
    participantAddress: '0xefgh...5678',
    proofType: 'photo',
    proofUrl: 'camp_setup_02.jpg',
    status: 'approved',
    payoutStatus: 'processing',
    payoutEta: '2026-04-13',
    validationStage: 'decision',
    submittedAt: '2026-04-09T16:20:00Z',
    reward: 25,
  },
];

export const adminStats = {
  totalQuests: 12,
  activeQuests: 5,
  totalSubmissions: 487,
  approvalRate: 84,
  totalPaidOut: 9850,
  pendingReview: 23,
};
