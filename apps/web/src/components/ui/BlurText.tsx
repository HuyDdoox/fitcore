'use client';

import { Fragment } from 'react';
import { motion } from 'framer-motion';

interface BlurTextProps {
  text: string;
  className?: string;
  delay?: number;
}

/**
 * React Bits-inspired BlurText reveal: animates each word from blurred/shifted
 * into razor-sharp focus with crisp architectural easing.
 */
export function BlurText({ text, className = '', delay = 0 }: BlurTextProps) {
  const words = text.split(' ');
  return (
    <span className={className}>
      {words.map((word, idx) => (
        <Fragment key={`${word}-${idx}`}>
          <motion.span
            initial={{ opacity: 0, filter: 'blur(10px)', y: 18 }}
            animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
            transition={{
              duration: 0.45,
              delay: delay + idx * 0.045,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="inline-block py-0.5"
          >
            {word}
          </motion.span>
          {idx < words.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
    </span>
  );
}
