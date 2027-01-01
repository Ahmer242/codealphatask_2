import SplashController from './SplashController';
import './splash.css';

export default function SplashRoot() {
  if (process.env.NEXT_PUBLIC_SPLASH !== 'on') {
    return null;
  }

  return <SplashController />;
}
