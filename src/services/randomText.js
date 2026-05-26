const SIMPLE_WORDS = [
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'it',
  'for', 'not', 'on', 'with', 'he', 'as', 'you', 'do', 'at', 'this',
  'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her', 'she', 'or',
  'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what',
  'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me',
  'when', 'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know',
  'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could',
  'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come',
  'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how',
  'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because',
  'any', 'these', 'give', 'day', 'most', 'us', 'is', 'was', 'are', 'been',
  'find', 'here', 'thing', 'both', 'long', 'each', 'being', 'under',
  'such', 'made', 'part', 'same', 'where', 'still', 'own', 'need',
  'tell', 'may', 'put', 'show', 'try', 'ask', 'turn', 'call', 'keep',
  'point', 'move', 'must', 'right', 'too', 'does', 'did', 'big', 'high',
  'off', 'end', 'place', 'small', 'few', 'while', 'again', 'old', 'run',
  'away', 'next', 'set', 'down', 'every', 'around', 'home', 'hand', 'great',
  'never', 'world', 'mean', 'life', 'house', 'much', 'left', 'man', 'read',
  'last', 'school', 'open', 'start', 'might', 'night', 'real', 'city',
  'name', 'head', 'line', 'side', 'kind', 'child', 'form', 'land', 'write',
  'state', 'word', 'fact', 'play', 'course', 'room', 'book', 'water', 'light',
  'face', 'three', 'group', 'four', 'five', 'seem', 'help', 'second', 'order',
  'always', 'saw', 'best', 'body', 'hear', 'become', 'little', 'car', 'those',
  'feel', 'since', 'late', 'number', 'hold', 'add', 'through', 'yet', 'got',
  'let', 'far', 'eye', 'enough', 'almost', 'along', 'between', 'thought',
  'stop', 'walk', 'stand', 'sit', 'eat', 'sleep', 'drive', 'talk', 'listen',
  'watch', 'wait', 'send', 'bring', 'change', 'follow', 'build', 'learn',
  'leave', 'begin', 'close', 'answer', 'grow', 'carry', 'draw', 'live',
  'spend', 'reach', 'speak', 'believe', 'allow', 'meet', 'pay', 'lose', 'win'
];

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomText(mode = 'sentences', gameMode = 'classic') {
  let count;
  switch (gameMode) {
    case 'marathon':
      count = randomInt(120, 150);
      break;
    case 'suddendeath':
      count = randomInt(30, 40);
      break;
    default:
      count = randomInt(40, 50);
  }

  const words = [];
  for (let index = 0; index < count; index += 1) {
    words.push(SIMPLE_WORDS[randomInt(0, SIMPLE_WORDS.length - 1)]);
  }

  return words.join(' ');
}

module.exports = {
  getRandomText
};
