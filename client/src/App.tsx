import { useEffect, useState } from 'react';
import { fetchDatasets } from './api/chatApi';
import { ChatWindow } from './components/chat/ChatWindow';

const FALLBACK_EXAMPLES = [
  'Show monthly onboarding applications by customer segment',
  'Which branches have the highest rejection rate?',
  'Compare retail and SME onboarding volumes',
  'Show the top five customers by transaction value',
];

export function App() {
  const [examples, setExamples] = useState<string[]>(FALLBACK_EXAMPLES);
  const [apiDown, setApiDown] = useState(false);
  const [planner, setPlanner] = useState<string | null>(null);

  useEffect(() => {
    fetchDatasets().then((res) => {
      if (res.success) {
        setExamples(res.data.exampleQuestions);
        setPlanner(res.data.planner);
      } else {
        setApiDown(true);
      }
    });
  }, []);

  return (
    <div className="app">
      <header>
        <div className="title-row">
          <h1>Conversational Data Analyst</h1>
          {planner && <span className="badge" title="Query planner">AI: {planner}</span>}
        </div>
        <p>Natural-language questions over synthetic banking data</p>
      </header>
      {apiDown && <div className="banner">The API is unreachable. Start the server with <code>npm run dev</code>.</div>}
      <ChatWindow exampleQuestions={examples} />
    </div>
  );
}
