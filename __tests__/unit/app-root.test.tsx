/** App root: the error boundary's fallback and recovery. */
import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { ErrorBoundary } from '../../src/components/ui/ErrorBoundary';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const texts = (t: ReactTestRenderer.ReactTestRenderer) => t.root.findAllByType(Text).map((n) => n.props.children).flat().join(' ');

test('a render error shows "Something went wrong", and Try again remounts the tree', async () => {
  let fail = true;
  const Boom = () => {
    if (fail) throw new Error('boom');
    return <Text>recovered</Text>;
  };
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
  });
  expect(texts(tree)).toContain('Something went wrong');
  expect(spy.mock.calls.some((c) => c[0] === '[ErrorBoundary]')).toBe(true);
  fail = false;
  const retry = tree.root.findAll((n) => typeof n.props.onClick === 'function')[0];
  await act(async () => retry.props.onClick());
  expect(texts(tree)).toContain('recovered');
  spy.mockRestore();
});
