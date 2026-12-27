import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { PolicyHeading, PolicySection as S } from "../policy-parts";

export const metadata: Metadata = { title: "Privacy · Bodi", description: "How Bodi, your saved sessions and the Bodi Chrome extension handle your data." };

export default function Privacy() {
  return (
    <>
      <SiteHeader />
      <main className="site-width policy">
        <PolicyHeading title="Privacy policy" updated="27 December 2026">
          This covers the Bodi website and the Bodi Chrome extension.
        </PolicyHeading>
        <div className="policy-body">
          <S title="The short version">
            <p>Bodi keeps what it needs to run your focus sessions and show you your history. Live focus detection runs on your computer. Bodi reads a web page only when a focus check or a request you made needs it. We don&apos;t sell data or show ads. We count page visits without cookies. You log in with an account, so your history follows you between browsers. Planner tasks are saved with your account until you remove them or delete your data. Your calendar stays on your computer. You can delete everything at any time from <Link className="link" href="/account">Settings</Link>.</p>
          </S>
          <S title="Your account">
            <p>Accounts are run by Clerk. When you sign up, Clerk stores your email address, your password (as a hash) or the Google or other account you log in with, your profile photo if you add one, and details of your log-ins such as device and IP address. Bodi&apos;s own database stores only the ID Clerk gives your account, not your email or password. Clerk sets the cookies it needs to keep you logged in.</p>
            <p>Your sessions are kept in a private workspace. A secure, HTTP-only cookie opens it in your browser, and we store only a hash of that cookie&apos;s token. It lasts 30 days from when you last used Bodi. If you started Bodi before accounts existed, or where they are switched off, your workspace is linked only to your browser, that cookie lasts up to about a year, and clearing this site&apos;s cookies disconnects you from it. We also store the version and time of the Terms you agreed to and, if you give one, the name Bodi calls you.</p>
          </S>
          <S title="Groups and focus rooms">
            <p>When you create or join a group, its members can see your Bodi name, your focus score and the numbers behind it (focus time, focus percentage, blocks finished, distractions counted and streak), and whether you&apos;re focusing now. In a focus room they also see that you joined and how long the block is. They never see your tasks or the sites you visit.</p>
            <p>A group is invite-only unless the person who made it opens it to everyone. An open group&apos;s name, description and number of members are shown to anyone logged in to Bodi, and anyone can join it. If you report a group or a person, we store who reported, who or what it was about and the reason you give. If a group&apos;s owner removes you, we keep a note so you can&apos;t rejoin. Deleting your workspace removes your memberships and any groups you created.</p>
            <p>The image you can share after a block is made in your browser and isn&apos;t sent to Bodi. It shows the task name only if you tick that box.</p>
          </S>
          <S title="Your session history">
            <p>For each focus session we store the task name you typed, its length, when it started, paused and ended, and the events below (for example &quot;tab drift to youtube.com&quot;). This is what powers your dashboard, streaks and stats. It stays until you delete it from Settings. A workspace without an account that is left unused for about a year, after its browser cookie has expired, may be deleted. Old guest sessions without a workspace are deleted after 24 hours.</p>
          </S>
          <S title="Pages you visit (during a focus block only)">
            <p>To tell a work video from a random one, the extension reads a page&apos;s title, search query, video channel, first heading and description, and counts scrolling, clicks and key presses (never which keys or what you type). This is judged inside your browser. Only for pages the local rules can&apos;t decide, and only if &quot;Check pages I&apos;m unsure about&quot; is on in the extension&apos;s settings, your task, the page&apos;s address, title and the first 500 characters of its text are sent to Bodi&apos;s server and its AI provider for a verdict, once per page. Bodi never does this in private windows or on the mail, banking and web messaging sites it recognises, and doesn&apos;t store that text. When a page is off task, your history records the domain only. Outside a focus block the page reader does nothing.</p>
          </S>
          <S title="Asking Bodi to open a blocked site">
            <p>When you ask Bodi to let you onto a site he is keeping shut, what you typed, the minutes you asked for, the site&apos;s name, your task and the time left go to Bodi&apos;s server and its AI provider so he can decide. While the site is open, the title and address of pages you visit on that site, which the extension can&apos;t judge by itself, are sent the same way to check they match what you asked for. The text of those pages is never sent, nothing from private windows or from the mail, banking and web messaging sites he recognises is checked this way, and Bodi doesn&apos;t store any of it on the server. It stops when the time is up or you press Done.</p>
          </S>
          <S title="Asking Bodi to do things">
            <p>When you send Bodi a request (from the lock-in chat or the extension), the request goes to Bodi&apos;s servers and its AI provider, which picks actions from a fixed list. To carry it out, Bodi can open tabs, follow links, click buttons, scroll, choose options, press keys and type into search boxes and documents. To decide what to do next, it sends our servers and the AI provider the tab&apos;s title and address, the labels of links, buttons and fields on the page and, when it needs to read the page, that page&apos;s visible text. To find resources you ask for, Bodi can also run a web search on DuckDuckGo (or Bing if that fails) in a background tab and read the results, or briefly open a result page to check it, closing those tabs again straight away. Those searches come from your own browser, like any search you make. When layout or pictures matter, Bodi can also take a screenshot of the tab it is working in (including background tabs) and send that image to our servers and the AI provider for the next step. This happens only for the tabs a request works on, only while it runs, and page contents and screenshots are not stored by Bodi. The AI provider may keep a screenshot with that conversation under its own retention settings. Bodi&apos;s final reply is stored in your history.</p>
            <p>Bodi never types into password, payment or security-code fields and never sends what is in them. It won&apos;t press buy, pay, delete, post or send unless your request asks for exactly that, and closing tabs asks you first. For typing into rich editors, real clicks and scrolls, screenshots and keeping a background tab drawing while it works, Bodi briefly uses Chrome&apos;s debugger connection on that one tab; Chrome shows a bar while it does.</p>
          </S>
          <S title="Google Drive">
            <p>Google Drive is optional. You choose the individual files Bodi can access in Google’s file picker. Bodi uses that access to find and open files you ask for and, on request, read a short plain-text excerpt from a Google Doc or Slides. Bodi doesn’t edit your files. Bodi’s use of Google data follows the <a className="link" href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
            <p>Bodi stores an encrypted Google refresh token with your workspace. When you ask to open a file from Drive, its link goes straight to your paired Chrome. The Drive lookup itself doesn’t send its results or excerpts to Bodi’s AI providers. Disconnect in Settings to remove the connection or revoke access in your Google Account. Deleting the workspace removes its saved credentials.</p>
          </S>
          <S title="Your calendar and planner">
            <p>For each planner task we store its name, length, start time, deadline, when you finished it and how many times it moved, so your plan is the same in every browser. Finished tasks stop showing after two months. Older tasks saved in this browser move to your account the first time you open Bodi. Plan my day, re-planning and the weekly review run in your browser. If you press &quot;Split&quot; on a task, its name and length go to our AI provider to suggest smaller steps.</p>
            <p>Calendars are optional. If you connect one on the Planner page, its private link or Notion token, and the events read with it, are kept in the Chrome extension on your computer and are not sent to Bodi&apos;s servers. Bodi only reads them. If &quot;Let Bodi&apos;s AI sort titles it can&apos;t place&quot; is on, the title, start time and length of events the built-in rules can&apos;t recognise are sent to our servers and the AI provider to tell work from breaks, and Bodi doesn&apos;t store them there. If you press &quot;Set it up&quot;, the event&apos;s title is sent as part of that request. When focus mode starts for a planned event, its title becomes the task name in your session history. Remove a calendar on the Planner page at any time.</p>
          </S>
          <S title="AI agents you connect">
            <p>You can let another AI assistant, such as Claude, into your plan. It&apos;s off until you say yes on a page that names it. A connected agent can see your task list with its times and deadlines, and when you&apos;re busy. It can suggest steps and leave short notes. It never sees your events&apos; titles, the sites you visit, your sessions or your score, and it can&apos;t control your browser.</p>
            <p>To say when you&apos;re busy, the start and end times of your calendar events for the next two weeks, and your time zone, are sent to our server while an agent is connected, never what the events are. We store those times, the agent&apos;s name, when it last used Bodi, and what it suggested. Its access keys are stored only as hashes. Whatever an agent reads is then handled under its own provider&apos;s privacy policy. Disconnect it at any time in Settings.</p>
          </S>
          <S title="Paying for Pro">
            <p>If you buy Pro, you pay on Stripe&apos;s page. Stripe takes your name, email, billing address and card details and we never receive your card number. We store which plan you&apos;re on, when it renews or ends, and Stripe&apos;s reference numbers for you and your subscription. The extension carries a note of your plan, with nothing about who you are, so Bodi&apos;s AI knows your limits. Stripe keeps payment records for as long as the law requires, also after you delete Bodi.</p>
          </S>
          <S title="Classroom, Meet and Slack">
            <p>These optional connections use encrypted credentials stored with your workspace. On request, Bodi looks up published assignments and deadlines in your Classroom classes, Meet links in your primary Google Calendar, and public Slack channels you joined and recent messages when you give a channel and keyword. Slack message text is used only to match a keyword and is never sent to Bodi’s AI providers.</p>
            <p>These lookups don’t post messages, submit assignments or enter meetings. When you ask Bodi to open a link, it goes straight to your paired Chrome. Disconnect in Settings or revoke access with the provider. Deleting the workspace removes its saved credentials.</p>
          </S>
          <S title="Telling us what went wrong">
            <p>If you send feedback, we store your message with your account. Bodi&apos;s last few actions in Chrome, which can include names of pages and sites he worked on, are attached only if you tick that box, and you can read them before sending.</p>
          </S>
          <S title="Who else processes data">
            <p>Bodi runs on Vercel (hosting), Supabase (database) and Clerk (accounts and log-in). Stripe handles payments if you buy Pro. Requests to the agent go to the AI provider configured at the time: ElevenLabs, Groq or Nebius Token Factory. They process data only to provide the service to us.</p>
            <p>Vercel Web Analytics counts visits to this site: the page, the site you came from, your country, and the kind of browser and device. It uses no cookies. Bodi removes everything after the page&apos;s address first, so task names and invite codes aren&apos;t included. The extension isn&apos;t counted.</p>
          </S>
          <S title="Stored in your browser">
            <p>The extension keeps its pairing token, settings and recent nudges in <code>chrome.storage.local</code>; disconnecting removes the token. It also keeps a copy of today&apos;s planned tasks so it can start them on time. The website keeps your workspace cookie, your working hours and your lock-in chat.</p>
            <p>During a focus session the extension measures how much of it you spend working, distracted, idle or away. It uses Chrome’s idle state (only whether there was keyboard or mouse input in the last 90 seconds, never what you typed) and whether the current tab is blocked. Bodi receives only the number of seconds in each of those four kinds.</p>
          </S>
          <S title="How we use this data">
            <p>Bodi&apos;s use of information from Chrome follows the Chrome Web Store User Data Policy, including the Limited Use requirements. We use it only to set up your work and keep you on it, share it only with the services listed above to do that, never sell it, and never use it for ads or to judge whether to lend to you.</p>
          </S>
          <S title="Your choices">
            <p>You can see your history on the dashboard, change or remove your name, disconnect Chrome, download everything this site keeps about you, and delete your data at any time. Deleting cancels a Pro subscription and permanently removes your account, workspace, sessions, events and device connections straight away. Questions or requests: open an issue on the project&apos;s GitHub page.</p>
          </S>
          <S title="Not collected">
            <p>Bodi does not receive microphone recordings, browsing history beyond what is described above, keystrokes, contacts, passwords or payment details. No ads, no selling of data, no tracking across other sites.</p>
          </S>
          <p className="start-hint">See also the <Link className="link" href="/terms">Terms of Service</Link>.</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
