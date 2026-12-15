// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

// jsdom (used by Jest) does not provide TextEncoder/TextDecoder, which
// react-router-dom v7 relies on at import time.
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
