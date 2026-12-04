import { useCallback, useMemo, useRef, useState } from 'react';
import { faker } from '@faker-js/faker';
import {
  ChatViewer,
  ChatViewerHandle,
  followAtBottom,
  followEveryMessage,
  followMessagesAtBottom,
  followMessagesBy,
  OnMessagesCallback,
  pinMessagesBy,
} from '../lib';
import classes from './App.module.css';

const WIX_ICON = 'https://simpleicons.org/icons/wix.svg';

interface Message {
  id: string;
  /** Stays the same when the server replaces the optimistic `id`. */
  clientId?: string;
  role: 'user' | 'assistant';
  content: string;
  name?: string;
  userpic: string;
}

type FollowStrategy =
  | 'always'
  | 'never'
  | 'at-bottom'
  | 'only-received'
  | 'pin-sent';

function userMessage(): Message {
  const sex = faker.person.sexType();

  return {
    id: faker.string.alphanumeric(10),
    role: 'user',
    content: faker.lorem.sentences({ min: 1, max: 10 }),
    name: faker.person.firstName(sex),
    userpic: faker.image.personPortrait({ sex }),
  };
}

function assistantMessage(): Message {
  return {
    id: faker.string.alphanumeric(10),
    role: 'assistant',
    content: faker.lorem.sentence(),
    name: 'Wix AI Assistant',
    userpic: WIX_ICON,
  };
}

function randomMessage(): Message {
  const role = faker.helpers.arrayElement(['user', 'assistant']);
  return role === 'user' ? userMessage() : assistantMessage();
}

function generateMessages(n: number): Message[] {
  return Array.from({ length: n }, () => randomMessage());
}

function Message(props: Message) {
  return (
    <div
      tabIndex={0}
      className={[classes.message, classes[props.role]].join(' ')}
    >
      <img
        className={classes.userpic}
        src={props.userpic}
        alt={`${props.role} avatar`}
      />
      <div className={classes.bubble}>
        <strong>{props.name}</strong>
        <p>{props.content}</p>
      </div>
    </div>
  );
}

function Loader() {
  return <div className={classes.loader}>Loading...</div>;
}

function App() {
  const chatRef = useRef<ChatViewerHandle<Message>>(null);
  const [messages, setMessages] = useState<Message[]>(generateMessages(10));
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [wide, setWide] = useState(true);
  const [tall, setTall] = useState(true);
  const [followStrategy, setFollowStrategy] =
    useState<FollowStrategy>('always');
  const [followResize, setFollowResize] = useState(true);

  const styles = useMemo(
    () => ({
      width: wide ? '100%' : '60%',
      height: tall ? '100%' : '60%',
      backgroundColor: '#fefefe',
      border: '1px solid #ddd',
    }),
    [wide, tall],
  );

  const onNewMessages = useMemo<OnMessagesCallback<Message>>(() => {
    switch (followStrategy) {
      case 'always':
        return followEveryMessage();
      case 'never':
        return () => {};
      case 'at-bottom':
        return followMessagesAtBottom();
      case 'only-received':
        return followMessagesBy(message => message.role === 'assistant');
      case 'pin-sent':
        // The sent message goes to the top; the answer fills the room under it.
        return pinMessagesBy(message => message.role === 'user', {
          offset: 12,
          smooth: true,
        });
      default:
        return () => {};
    }
  }, [followStrategy]);

  const prependMessages = (n: number) =>
    setMessages(prev => [...generateMessages(n), ...prev]);
  const appendMessages = (n: number) =>
    setMessages(prev => [...prev, ...generateMessages(n)]);

  // A reply that grows in place, and gets its final id when it is complete.
  const streamReply = (sentences = 12) => {
    const reply: Message = {
      ...assistantMessage(),
      clientId: faker.string.alphanumeric(10),
      content: '',
    };
    const words = faker.lorem.sentences(sentences).split(' ');
    setMessages(prev => [...prev, reply]);

    let count = 0;
    const timer = setInterval(() => {
      count += 3;
      const done = count >= words.length;
      setMessages(prev =>
        prev.map(message =>
          message.clientId === reply.clientId
            ? {
                ...message,
                id: done ? faker.string.alphanumeric(10) : message.id,
                content: words.slice(0, count).join(' '),
              }
            : message,
        ),
      );
      if (done) clearInterval(timer);
    }, 80);
  };

  // A sent message that gets its final id from the "server", and then a streamed answer.
  const ask = (sentences: number) => {
    const question: Message = {
      ...userMessage(),
      clientId: faker.string.alphanumeric(10),
      content: faker.lorem.sentence(),
    };
    setMessages(prev => [...prev, question]);
    setTimeout(
      () =>
        setMessages(prev =>
          prev.map(message =>
            message.clientId === question.clientId
              ? { ...message, id: faker.string.alphanumeric(10) }
              : message,
          ),
        ),
      300,
    );
    setTimeout(() => streamReply(sentences), 700);
  };

  const onContentResize = useMemo(
    () => (followResize ? followAtBottom<Message>() : undefined),
    [followResize],
  );

  const loadHistory = useCallback(() => {
    if (isLoadingHistory) return;
    setIsLoadingHistory(true);

    setTimeout(() => {
      prependMessages(10);
      setIsLoadingHistory(false);
    }, 1000); // Simulate network delay
  }, [isLoadingHistory]);

  return (
    <div className={classes.body}>
      <div className={classes.toolbar}>
        <div className={classes.group}>
          <strong>Dimensions</strong>
          <div className={classes.field}>
            <p>width</p>
            <button onClick={() => setWide(!wide)}>
              {wide ? 'Narrow' : 'Wide'}
            </button>
          </div>
          <div className={classes.field}>
            <p>height</p>
            <button onClick={() => setTall(!tall)}>
              {tall ? 'Short' : 'Tall'}
            </button>
          </div>
        </div>

        <div className={classes.group}>
          <strong>Messages</strong>
          <div className={classes.field}>
            <p>prepend</p>
            <button onClick={() => prependMessages(1)}>1</button>
            <button onClick={() => prependMessages(10)}>10</button>
            <button onClick={() => prependMessages(1000)}>1000</button>
          </div>
          <div className={classes.field}>
            <p>append</p>
            <button onClick={() => appendMessages(1)}>1</button>
            <button onClick={() => appendMessages(10)}>10</button>
            <button onClick={() => appendMessages(1000)}>1000</button>
          </div>
          <div className={classes.field}>
            <p>stream</p>
            <button onClick={() => streamReply()}>Reply</button>
          </div>
          <div className={classes.field}>
            <p>ask</p>
            <button onClick={() => ask(4)}>Short</button>
            <button onClick={() => ask(60)}>Long</button>
          </div>
          <div className={classes.field}>
            <p>clear</p>
            <button onClick={() => setMessages([])}>Clear</button>
          </div>
        </div>

        <div className={classes.group}>
          <strong>Logic</strong>
          <div className={classes.field}>
            <p>follow new messages</p>
            <select
              value={followStrategy}
              onChange={e =>
                setFollowStrategy(e.target.value as FollowStrategy)
              }
            >
              <option value="always">Always</option>
              <option value="never">Never</option>
              <option value="at-bottom">At bottom</option>
              <option value="only-received">Only received</option>
              <option value="pin-sent">Pin sent</option>
            </select>
          </div>
          <div className={classes.field}>
            <p>follow content resize</p>
            <input
              type="checkbox"
              checked={followResize}
              onChange={e => setFollowResize(e.target.checked)}
            />
          </div>
        </div>

        <div className={classes.group}>
          <strong>Actions</strong>
          <div className={classes.field}>
            <p>jump to</p>
            <button onClick={() => chatRef.current?.scrollToTop()}>Top</button>
            <button onClick={() => chatRef.current?.scrollToBottom()}>
              Bottom
            </button>
          </div>
        </div>
      </div>
      <div className={classes.content}>
        <ChatViewer<Message>
          ref={chatRef}
          style={styles}
          overscan={10}
          messages={messages}
          renderMessage={message => <Message {...message} />}
          getKey={message => message.clientId ?? message.id}
          onNewerMessages={onNewMessages}
          onContentResize={onContentResize}
          prefix={isLoadingHistory ? <Loader /> : null}
          historyEndOffset={100}
          onHistoryEndReached={loadHistory}
        />
      </div>
      <div className={classes.debug}>
        <strong>Items (index: id)</strong>
        <pre>
          {messages.map((msg, idx) => (
            <div key={msg.id}>
              {idx}: {msg.id}
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

export default App;
