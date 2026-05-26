const { promisePool } = require('../db/pool');

const texts = [
  { content: 'The quick brown fox jumps over the lazy dog near the riverbank.', difficulty: 'easy' },
  { content: 'She sells seashells by the seashore every sunny summer morning.', difficulty: 'easy' },
  { content: 'A journey of a thousand miles begins with a single step forward.', difficulty: 'easy' },
  { content: 'Time flies like an arrow but fruit flies like a banana always.', difficulty: 'easy' },
  { content: 'Every expert was once a beginner who refused to give up trying.', difficulty: 'easy' },
  { content: 'Practice makes perfect so keep working hard every single day.', difficulty: 'easy' },
  {
    content: 'Technology is rapidly changing how we communicate and work together in modern society.',
    difficulty: 'medium'
  },
  {
    content: 'Scientists discovered that regular exercise improves both physical health and mental clarity.',
    difficulty: 'medium'
  },
  {
    content: 'The ancient library contained thousands of scrolls documenting centuries of human knowledge.',
    difficulty: 'medium'
  },
  { content: 'Creativity is intelligence having fun with unexpected combinations of existing ideas.', difficulty: 'medium' },
  {
    content: 'Success is not final and failure is not fatal only the courage to continue counts.',
    difficulty: 'medium'
  },
  {
    content: 'Quantum entanglement represents one of the most counterintuitive aspects of modern physics research.',
    difficulty: 'hard'
  },
  {
    content: 'Neuroplasticity demonstrates the remarkable ability of the brain to reorganize itself throughout life.',
    difficulty: 'hard'
  },
  {
    content:
      'Cryptographic algorithms form the backbone of modern digital security protecting sensitive information globally.',
    difficulty: 'hard'
  },
  {
    content: 'Bioluminescence whereby organisms produce light through chemical reactions continues to inspire scientists.',
    difficulty: 'hard'
  }
];

async function run() {
  const clear = process.argv.includes('--clear');

  if (clear) {
    await promisePool.query('DELETE FROM texts');
    console.log('Cleared existing texts.');
  }

  for (const text of texts) {
    const wordCount = text.content.trim().split(/\s+/).length;
    await promisePool.execute('INSERT INTO texts (content, difficulty, word_count, category) VALUES (?, ?, ?, ?)', [
      text.content,
      text.difficulty,
      wordCount,
      'fallback'
    ]);
  }

  console.log(`Seeded ${texts.length} texts.`);
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exit(1);
  });
