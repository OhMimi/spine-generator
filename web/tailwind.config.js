export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Spine 4.2 Professional Graphite Theme
        spine: {
          viewport: '#232323',
          panel: '#2b2b2b',
          header: '#333333',
          control: '#3c3c3c',
          controlHover: '#484848',
          input: '#1e1e1e',
          border: '#191919',
          borderLight: '#454545',
          text: '#dcdcdc',
          muted: '#9a9a9a',
          setup: '#4c8fe3',
          animate: '#d94d4d',
          key: '#f08b36',
          green: '#5bc269',
          yellow: '#e6c54c',
          purple: '#b678e8',
        },
        // Keep legacy aliases for ControlPanel compatibility
        panel: '#2b2b2b',
        surface: '#333333',
        border: '#191919',
      },
    },
  },
  plugins: [],
};
