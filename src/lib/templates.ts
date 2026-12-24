import type { Category, ExperienceLevel } from '@/types';

/**
 * Starting points for new projects. Entirely optional: picking one just pre-fills the Create form,
 * every field stays editable, and creating a project from scratch is unchanged.
 */
export interface ProjectTemplate {
  id: string;
  name: string;
  blurb: string;
  category: Category;
  /** Honest estimate of how hard this is to build, shown to the owner and applied as the project's level. */
  difficulty: ExperienceLevel;
  description: string;
  techStack: string[];
  weeklyHours: number;
  roles: { title: string; description: string; skills: string[]; hours: number }[];
}

export const TEMPLATES: ProjectTemplate[] = [
  {
    id: 'ai-app', name: 'AI-powered app', blurb: 'A model behind a simple interface', category: 'AI / ML', difficulty: 'Intermediate',
    description: 'An application that uses a machine-learning model to solve a specific problem for real users. We will collect or find data, train and evaluate a model, and wrap it in an API and a simple interface people can try.',
    techStack: ['Python', 'PyTorch', 'FastAPI', 'React'], weeklyHours: 8,
    roles: [
      { title: 'ML Engineer', description: 'Prepare data, train and evaluate the model, and track how well it works.', skills: ['Python', 'PyTorch'], hours: 6 },
      { title: 'Backend Developer', description: 'Serve the model through an API and handle storage.', skills: ['FastAPI', 'Python'], hours: 5 },
      { title: 'Frontend Developer', description: 'Build the interface people use to try the model.', skills: ['React', 'TypeScript'], hours: 5 },
    ],
  },
  {
    id: 'web-saas', name: 'Full-stack web app', blurb: 'Sign-ups, a database and a deployed product', category: 'Software', difficulty: 'Intermediate',
    description: 'A full-stack web application with accounts, a database and a core workflow that solves a real problem for a small group of first users. We will design it, build it end to end and deploy it.',
    techStack: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'], weeklyHours: 8,
    roles: [
      { title: 'Frontend Developer', description: 'Build the screens and the core user flow.', skills: ['React', 'TypeScript'], hours: 6 },
      { title: 'Backend Developer', description: 'Design the data model, API and authentication.', skills: ['Node.js', 'PostgreSQL'], hours: 6 },
      { title: 'Product Designer', description: 'Wireframes, a simple design system and usability testing.', skills: ['Figma'], hours: 4 },
    ],
  },
  {
    id: 'mobile-app', name: 'Mobile app', blurb: 'An iOS and Android app people can install', category: 'Software', difficulty: 'Intermediate',
    description: 'A mobile application for iOS and Android built with one codebase. We will design the core experience, build it, test it on real phones and get it to early users.',
    techStack: ['React Native', 'TypeScript', 'Expo', 'Supabase'], weeklyHours: 8,
    roles: [
      { title: 'Mobile Developer', description: 'Build the app screens and navigation.', skills: ['React Native', 'TypeScript'], hours: 6 },
      { title: 'Backend Developer', description: 'Set up the database, auth and APIs.', skills: ['Supabase', 'SQL'], hours: 4 },
      { title: 'Product Designer', description: 'Design the core flow and test it with real users.', skills: ['Figma'], hours: 4 },
    ],
  },
  {
    id: 'open-source', name: 'Open-source tool', blurb: 'A library or CLI others can use', category: 'Developer Tools', difficulty: 'Beginner',
    description: 'An open-source library or command-line tool that solves a small, well-defined problem for developers. We will publish it with clear documentation and tests, and make it easy for newcomers to contribute.',
    techStack: ['TypeScript', 'Node.js', 'GitHub Actions'], weeklyHours: 5,
    roles: [
      { title: 'Core Developer', description: 'Build the main features and keep the API simple.', skills: ['TypeScript', 'Node.js'], hours: 5 },
      { title: 'Documentation Writer', description: 'Write the README, examples and getting-started guide.', skills: ['Writing'], hours: 3 },
      { title: 'Tester', description: 'Write tests, try it on real projects and report problems.', skills: ['Testing'], hours: 3 },
    ],
  },
];
